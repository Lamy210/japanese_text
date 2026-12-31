/**
 * リファクタリング候補のランキング。
 *
 * research doc §4.2 のスコアリング計算式に基づく:
 *   score = intentMatch + confidence + readabilityGain + brevityGain
 *         - semanticRisk - structurePenalty - duplicatePenalty
 *
 * 決定論的（乱数・時刻に依存しない）で、同一入力では常に同じ順序を返す。
 * reject 判定の候補は除外し、warn は pass より下位に配置する。
 */
import type { RefactorCandidate, RefactorIntent, EvaluatedCandidate } from './types'
import type { RewriteEvaluation } from '../rewrite/evaluate'
import { evaluateRewriteCandidate, surfaceSimilarity } from '../rewrite/evaluate'

/** ランキング時にユーザーが選択できる意図フィルタ */
export type IntentFilter = RefactorIntent | 'all'

export interface RankingOptions {
  /** ルールID (evaluateRewriteCandidate に渡す) */
  readonly ruleId?: string
  /** ユーザーが選択中の意図フィルタ (既定: 'meaning-preserving') */
  readonly intentFilter?: IntentFilter
  /** shorter 意図で最大加点に達する文字数削減率 (既定 0.3 = 30%削減で最大加点) */
  readonly brevityWeight?: number
}

const INTENT_MATCH_SCORE = 30
const CONFIDENCE_MAX = 20
const READABILITY_GAIN_MAX = 15
const BREVITY_GAIN_MAX = 10
const SEMANTIC_RISK_PENALTY: Readonly<Record<string, number>> = {
  low: 0,
  medium: 15,
  high: 50
} as const
const STRUCTURE_PENALTY_FACTOR = 5
const DUPLICATE_PENALTY = 25

/**
 * 生の候補文字列リストから EvaluatedCandidate[] を生成し、
 * スコア順にソートして返す。
 *
 * @param original - 置換対象の原文
 * @param candidates - 候補テキストの配列 (replacement + alternatives)
 * @param refactorCandidates - 対応する RefactorCandidate メタデータ (任意)
 * @param options - ランキング設定
 */
export function rankRefactorCandidates(
  original: string,
  candidates: readonly string[],
  refactorCandidates?: readonly RefactorCandidate[],
  options: RankingOptions = {}
): readonly EvaluatedCandidate[] {
  const filter = options.intentFilter ?? 'meaning-preserving'
  const brevityWeight = options.brevityWeight ?? 0.3

  const evaluated: EvaluatedCandidate[] = []
  const seenTexts = new Set<string>()

  for (let i = 0; i < candidates.length; i++) {
    const text = candidates[i]!
    const meta = refactorCandidates?.[i]

    // 重複候補は減点（fixCandidates で除去済みのはずだが防御的に）
    const isDuplicate = seenTexts.has(text)
    seenTexts.add(text)

    // 削除候補 ('') も評価対象にする（evaluateRewriteCandidate が warn を返す）
    const evaluation: RewriteEvaluation = evaluateRewriteCandidate(original, text, {
      ruleId: options.ruleId ?? meta?.ruleId
    })

    // reject は除外
    if (evaluation.status === 'reject') continue

    const intent: RefactorIntent = meta?.intent ?? inferIntent(options.ruleId ?? meta?.ruleId)
    const risk = evaluation.status === 'warn' ? 'medium' : 'low'
    const similarity = text === '' ? null : surfaceSimilarity(original, text)

    const score = computeScore({
      intent,
      filter,
      evaluation,
      original,
      candidate: text,
      similarity,
      isDuplicate,
      brevityWeight,
      evidence: meta?.evidence
    })

    evaluated.push({
      candidate: meta ?? {
        generatorId: 'unknown',
        ruleId: options.ruleId ?? 'unknown',
        start: 0,
        end: original.length,
        original,
        replacement: text,
        intent,
        spanScope: 'phrase'
      },
      decision: evaluation.status === 'warn' ? 'warn' : 'pass',
      risk,
      riskReasons: evaluation.reasons,
      semanticSimilarity: similarity,
      score,
      evaluation
    })
  }

  // スコア降順 → 同点は元の候補順（安定ソート）
  evaluated.sort((a, b) => b.score - a.score)
  // alternatives の上限 (10件) を適用
  return evaluated.slice(0, 10)
}

interface ScoreInput {
  intent: RefactorIntent
  filter: IntentFilter
  evaluation: RewriteEvaluation
  original: string
  candidate: string
  similarity: number | null
  isDuplicate: boolean
  brevityWeight: number
  evidence?: readonly string[]
}

function computeScore(input: ScoreInput): number {
  let score = 0

  // 1. 意図一致
  if (input.filter === 'all' || input.filter === input.intent) {
    score += INTENT_MATCH_SCORE
  }

  // 2. 信頼度 (辞書 prob やルールの確度)
  const confidence = extractConfidence(input.evidence)
  score += confidence * CONFIDENCE_MAX

  // 3. 読みやすさ改善 (文字数の適度な減少 = 簡潔化)
  if (input.candidate !== '') {
    const lenRatio = input.candidate.length / Math.max(1, input.original.length)
    // 0.7〜0.95 の範囲が最も良い簡潔化とみなす
    if (lenRatio >= 0.7 && lenRatio < 1.0) {
      score += READABILITY_GAIN_MAX * (1.0 - lenRatio) / 0.3
    }
  }

  // 4. 簡潔さ加点 (shorter 意図のときのみ)
  if (input.intent === 'shorter' && input.candidate !== '') {
    const reduction = 1.0 - input.candidate.length / Math.max(1, input.original.length)
    if (reduction > 0) {
      score += Math.min(BREVITY_GAIN_MAX, reduction * BREVITY_GAIN_MAX / input.brevityWeight)
    }
  }

  // 5. 意味リスク減点
  const riskPenalty = SEMANTIC_RISK_PENALTY[input.evaluation.status === 'warn' ? 'medium' : 'low'] ?? 0
  score -= riskPenalty

  // 6. 構造変化ペナルティ (文字数が大きく変わるほど減点)
  if (input.candidate !== '') {
    const ratio = input.candidate.length / Math.max(1, input.original.length)
    if (ratio > 2.0 || ratio < 0.3) {
      score -= STRUCTURE_PENALTY_FACTOR * 3
    } else if (ratio > 1.5 || ratio < 0.5) {
      score -= STRUCTURE_PENALTY_FACTOR
    }
  }

  // 7. 重複ペナルティ
  if (input.isDuplicate) {
    score -= DUPLICATE_PENALTY
  }

  // 8. 表層類似度の低い候補は減点（同意語置換は例外だが、ヒューリスティックとして）
  if (input.similarity !== null && input.similarity < 0.4) {
    score -= 10
  }

  return Math.round(score * 100) / 100
}

/** evidence から信頼度 (0..1) を抽出。PPDB prob など */
function extractConfidence(evidence?: readonly string[]): number {
  if (!evidence || evidence.length === 0) return 0.5
  for (const e of evidence) {
    const match = e.match(/prob[=:]\s*([\d.]+)/)
    if (match) {
      const prob = parseFloat(match[1]!)
      if (Number.isFinite(prob) && prob >= 0 && prob <= 1) return prob
    }
  }
  return 0.5
}

/** ルールIDからデフォルト意図を推定する（UIからも利用するためexport） */
export function inferIntent(ruleId?: string): RefactorIntent {
  if (!ruleId) return 'meaning-preserving'
  if (ruleId.includes('simple-ppdb')) return 'meaning-preserving'
  if (ruleId.includes('redundancy') || ruleId.includes('tautology')) return 'shorter'
  if (ruleId.includes('sentence-split')) return 'logical'
  if (ruleId.includes('enumeration')) return 'visual'
  if (ruleId.includes('nominalized-action')) return 'shorter'
  if (ruleId.includes('duplicate-sentence')) return 'shorter'
  return 'meaning-preserving'
}
