/**
 * 名詞化動作の動詞化候補生成器。
 *
 * 「確認を実施する」→「確認する」のような、名詞＋サ変接続動詞の回りくどい表現を
 * 簡潔な動詞形式に変換する候補を生成する。
 *
 * 安全性の制約:
 * - 「NをV」の直前・直後に助詞や修飾語がない単純な形のみ対象
 * - 「情報の確認を実施する」のように目的語が二重になる場合は生成しない
 *   （助詞の調整が必要で、機械的な置換は非文法的になるため）
 * - 引用内・コード内は除外
 *
 * 生成された候補は必ず evaluateRewriteCandidate を通してから提示する。
 */
import type { RefactorCandidate } from '../types'

/** サ変接続の名詞化動詞パターン */
const ACTION_NOUNS = '確認|検討|調査|検証|分析|評価|測定|点検|報告|連絡|相談|依頼|申請|届出|通知'

/** 対応する動詞終端形 */
const VERB_ENDINGS: Readonly<Record<string, string>> = {
  '実施しました': 'しました',
  '実施します': 'します',
  '実施する': 'する',
  '実施した': 'した',
  '行いました': 'しました',
  '行います': 'します',
  '行った': 'した',
  '行う': 'する'
}

const ACTION_VERBS = Object.keys(VERB_ENDINGS).join('|')

/**
 * 安全な置換対象: 「NをV」の前後にひらがな・カタカナが続かないこと。
 * 後続にkanaが続く場合（「実施したい」「行ったら」等）は活用途中のため除外。
 * 前方に「の」「な」等の助詞がある場合も除外（二重目的語の兆候）。
 */
const SAFE_PATTERN = new RegExp(
  `(?<![ぁ-んァ-ヶ])(${ACTION_NOUNS})を(${ACTION_VERBS})(?![ぁ-んァ-ヶ])`,
  'gu'
)

/** 引用マスク（nominalized-action.ts と同一ロジック） */
function maskJapaneseQuotations(text: string): string {
  return text.replace(/「[^」]*(?:」|$)|『[^』]*(?:』|$)/gu, (quote) => '\uFFFF'.repeat(quote.length))
}

export interface NominalizedVerbContext {
  /** マスク済みテキスト */
  readonly maskedText: string
  /** 元テキスト */
  readonly text: string
  /** ルールID */
  readonly ruleId: string
}

/**
 * 名詞化動作の動詞化候補を生成する。
 * 安全なパターン（「NをV」の単純形）に限定して候補を返す。
 */
export function generateNominalizedVerbCandidates(
  ctx: NominalizedVerbContext
): readonly RefactorCandidate[] {
  const results: RefactorCandidate[] = []
  const masked = maskJapaneseQuotations(ctx.maskedText)
  const re = new RegExp(SAFE_PATTERN.source, SAFE_PATTERN.flags)

  for (const m of masked.matchAll(re)) {
    const noun = m[1]!
    const verbEnding = m[2]!
    const simplifiedSuffix = VERB_ENDINGS[verbEnding]
    if (!simplifiedSuffix) continue

    const start = m.index
    const end = start + m[0].length
    const original = ctx.text.slice(start, end)
    const replacement = `${noun}${simplifiedSuffix}`

    // 追加の安全チェック: 置換範囲の直前に「の」「な」がないか確認
    // （「情報の確認を実施する」のような二重目的語パターンを除外）
    if (start > 0) {
      const prevChar = ctx.text[start - 1]
      if (prevChar === 'の' || prevChar === 'な') continue
    }

    results.push({
      generatorId: 'nominalized-verb',
      ruleId: ctx.ruleId,
      start,
      end,
      original,
      replacement,
      intent: 'shorter',
      spanScope: 'phrase',
      evidence: ['pattern:safe-nominalized-verb']
    })
  }

  return results
}
