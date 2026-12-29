/**
 * 言い換え・修正候補の安全評価。
 *
 * 候補を適用する前に、数値・単位・日付・URL・コード・英字の専門用語・
 * 否定・条件・義務/推奨/任意の区別・推測/断定・主体/対象が失われていないかを
 * 機械的に確認する。意味類似度だけでは意味保持を保証しないため、保護トークンの
 * 多重集合比較と文体・制約表現の減少チェックを組み合わせる。判定は保守的（fail-closed）。
 *
 * 任意の SemanticSimilarityEvaluator を渡すと、ルール評価を通った候補に
 * 意味類似度チェックを追加できる。評価器が失敗・不正な値を返した場合は
 * ルール評価のみで判定する（規則ベースの安全側は維持する）。
 */
export type RewriteStatus = 'pass' | 'warn' | 'reject'
export type RewriteCheckStatus = RewriteStatus | 'skipped'

export interface RewriteCheck {
  readonly id: string
  readonly label: string
  readonly status: RewriteCheckStatus
  readonly detail: string
}

export interface RewriteEvaluation {
  readonly status: RewriteStatus
  readonly reasons: readonly string[]
  /** 候補ランキング用スコア (pass=100, warn=50, reject=0) */
  readonly score: number
  /** 各観点の判定根拠（保護要素、文体、意味評価器など） */
  readonly checks: readonly RewriteCheck[]
}

/** 任意の意味評価器が返す結果。score は 0..1 の類似度 */
export interface SemanticEvaluatorResult {
  readonly score: number
  readonly modelId: string
  readonly license: string
}

export interface SemanticSimilarityEvaluator {
  evaluate(original: string, candidate: string): SemanticEvaluatorResult
}

export interface RewriteEvaluationOptions {
  /** ルール固有の理由メッセージを選ぶための任意コンテキスト */
  readonly ruleId?: string
  /** 任意の意味類似度評価器。未指定・失敗時はルール評価のみで判定する */
  readonly semanticEvaluator?: SemanticSimilarityEvaluator
  /** 意味類似度がこの値未満なら warn にする (既定 0.6) */
  readonly semanticThreshold?: number
}

export const DEFAULT_SEMANTIC_THRESHOLD = 0.6

interface TokenRule {
  readonly kind: string
  readonly pattern: RegExp
}

const TOKEN_RULES: readonly TokenRule[] = [
  { kind: 'URL', pattern: /https?:\/\/[^\s)）\]】]+/g },
  { kind: 'インラインコード', pattern: /`[^`\n]+`/g },
  { kind: '日付', pattern: /\d{4}年\d{1,2}月\d{1,2}日|\d{4}[/-]\d{1,2}[/-]\d{1,2}/g },
  { kind: '数値', pattern: /[0-9０-９]+(?:[.．][0-9０-９]+)?/g },
  { kind: '単位', pattern: /(?:%|％|円|件|人|回|日|時間|分|秒|ミリ秒|ms|KB|MB|GB|TB|KiB|MiB|GiB|TiB|kg|mg|km|cm|mm|個|名|社|週|年|月)/g },
  { kind: '英字語', pattern: /\b[A-Za-z][A-Za-z0-9_-]+\b/g }
]

const NEGATION = /(?:ない|ません|ないで|ず|ぬ|禁止|不可|してはいけない|てはいけない)/g
const CONDITION = /(?:もし|ならば|なら|たら|ければ|場合|とき|時|ただし|例外|限り|まで|以降|以前|より|以上|以下|未満|超)/g
const OBLIGATION = {
  義務: /(?:しなければならない|必要|必須|要する|してください|ください|すること)/g,
  推奨: /(?:推奨|望ましい|おすすめ|お勧め)/g,
  任意: /(?:任意|してよい|してもよい|可能)/g
} as const
const MODALITY = {
  '推測・可能性': /(?:可能性|おそれ|見込み|推測|おそらく|たぶん|はず|ようだ|らしい|かもしれない|とは限らない|とは言えない|と考えられる|とみられる|予定)/g,
  '断定・確定': /(?:必ず|確実|確定|事実|実際に|間違いなく|断定)/g
} as const
/** 誰が何に対して行うかを示す明示的な表現。助詞単位の解析は形態素解析導入時に拡張する。 */
const ROLE_MARKERS = /(?:によって|による|に対して|に対する|について|に関する|向け|宛て|担当|主体|対象|相手|受益者)/g
const POLITE = /(?:です|ます|ました|ません|でした|ください|ございます|いたします|おります|でございます)/g

function countOf(text: string, pattern: RegExp): number {
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  let count = 0
  while (regex.exec(text) !== null) count++
  return count
}

function tokenCounts(text: string, pattern: RegExp, kind: string): Map<string, number> {
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  const counts = new Map<string, number>()
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    // 全角数字→半角数字の Safe Fix は同じ数値として扱う
    const token = kind === '数値'
      ? match[0].replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/．/g, '.')
      : match[0]
    counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  return counts
}

function missingTokens(original: string, candidate: string, pattern: RegExp, kind: string): string[] {
  const before = tokenCounts(original, pattern, kind)
  const after = tokenCounts(candidate, pattern, kind)
  const missing: string[] = []
  for (const [token, count] of before) {
    if ((after.get(token) ?? 0) < count) missing.push(token)
  }
  return missing
}

function deletionReason(ruleId: string | undefined): string {
  if (ruleId === 'style/duplicate-sentence') {
    return '重複した文の削除候補です。前後の文と内容が重複していないか確認してください。'
  }
  if (ruleId === 'wording/redundancy') {
    return '冗長な表現の削除候補です。削っても意味が残るか前後の文脈を確認してください。'
  }
  return '文全体を削除する修正です。重複や不要な記述か確認してください。'
}

function bigramCounts(text: string): Map<string, number> {
  const chars = Array.from(text.replace(/\s+/gu, ''))
  const grams = chars.length < 2 ? chars : chars.map((char, index) =>
    index < chars.length - 1 ? char + chars[index + 1]! : ''
  ).filter((gram) => gram !== '')
  const counts = new Map<string, number>()
  for (const gram of grams) counts.set(gram, (counts.get(gram) ?? 0) + 1)
  return counts
}

/**
 * 埋め込み評価器がない場合の参考値。文字バイグラムのコサイン類似度 (0..1)。
 * 同意語への置換では低く出るため、単独で pass/reject の根拠にはしない。
 */
export function surfaceSimilarity(original: string, candidate: string): number {
  const a = bigramCounts(original)
  const b = bigramCounts(candidate)
  if (a.size === 0 || b.size === 0) return original.trim() === candidate.trim() ? 1 : 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (const count of a.values()) normA += count * count
  for (const count of b.values()) normB += count * count
  for (const [gram, countA] of a) {
    const countB = b.get(gram)
    if (countB !== undefined) dot += countA * countB
  }
  return Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB)))
}

interface SemanticCheckOutcome {
  readonly check: RewriteCheck
  readonly warning: string | null
}

function evaluateSemantic(
  original: string,
  candidate: string,
  evaluator: SemanticSimilarityEvaluator | undefined,
  threshold: number
): SemanticCheckOutcome {
  const fallback = `表層類似度 ${surfaceSimilarity(original, candidate).toFixed(3)}（参考値。意味保持の証明ではありません）`
  if (evaluator === undefined) {
    return {
      check: {
        id: 'semantic:similarity',
        label: '意味類似度',
        status: 'skipped',
        detail: `任意の意味評価器は未設定です。ルール評価のみで判定しました。${fallback}`
      },
      warning: null
    }
  }
  let result: SemanticEvaluatorResult
  try {
    result = evaluator.evaluate(original, candidate)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      check: {
        id: 'semantic:similarity',
        label: '意味類似度',
        status: 'skipped',
        detail: `意味評価器の評価に失敗したためルール評価のみで判定しました: ${message}`
      },
      warning: null
    }
  }
  const valid = typeof result === 'object' && result !== null
    && typeof result.score === 'number' && Number.isFinite(result.score)
    && result.score >= 0 && result.score <= 1
    && typeof result.modelId === 'string' && result.modelId.trim() !== ''
    && typeof result.license === 'string' && result.license.trim() !== ''
  if (!valid) {
    return {
      check: {
        id: 'semantic:similarity',
        label: '意味類似度',
        status: 'skipped',
        detail: '意味評価器の結果が不正なためルール評価のみで判定しました'
      },
      warning: null
    }
  }
  const detail = `類似度 ${result.score.toFixed(3)}（基準 ${threshold.toFixed(2)}、${result.modelId} / ${result.license}）`
  if (result.score < threshold) {
    return {
      check: { id: 'semantic:similarity', label: '意味類似度', status: 'warn', detail },
      warning: `意味類似度が低い (${result.score.toFixed(3)} / 基準 ${threshold.toFixed(2)}; ${result.modelId})。意味が変わっていないか確認してください。`
    }
  }
  return {
    check: { id: 'semantic:similarity', label: '意味類似度', status: 'pass', detail },
    warning: null
  }
}

function semanticThresholdOf(options: RewriteEvaluationOptions): number {
  const requested = options.semanticThreshold
  return typeof requested === 'number' && Number.isFinite(requested) && requested >= 0 && requested <= 1
    ? requested
    : DEFAULT_SEMANTIC_THRESHOLD
}

/** 候補を評価し、保護要素の欠落は reject、文体差・削除・大きな長さ変化は warn とする */
export function evaluateRewriteCandidate(
  original: string,
  candidate: string,
  options: RewriteEvaluationOptions = {}
): RewriteEvaluation {
  const reasons: string[] = []
  const checks: RewriteCheck[] = []

  // 削除候補は意図的な操作として「要確認」に留める（重複文の削除など）
  if (candidate.trim() === '') {
    const reason = deletionReason(options.ruleId)
    return {
      status: 'warn',
      reasons: [reason],
      score: 50,
      checks: [
        { id: 'deletion', label: '削除候補', status: 'warn', detail: reason },
        {
          id: 'semantic:similarity',
          label: '意味類似度',
          status: 'skipped',
          detail: '削除候補のため意味評価器は実行しません'
        }
      ]
    }
  }

  for (const rule of TOKEN_RULES) {
    const missing = missingTokens(original, candidate, rule.pattern, rule.kind)
    if (missing.length > 0) {
      const detail = `欠落: ${missing.slice(0, 3).join('、')}`
      reasons.push(`${rule.kind}が保持されていません: ${missing.slice(0, 3).join('、')}`)
      checks.push({ id: `protected:${rule.kind}`, label: `${rule.kind}の保持`, status: 'reject', detail })
    } else {
      checks.push({ id: `protected:${rule.kind}`, label: `${rule.kind}の保持`, status: 'pass', detail: '保持' })
    }
  }

  const checkReduced = (id: string, label: string, pattern: RegExp, missingReason: string): void => {
    const before = countOf(original, pattern)
    const after = countOf(candidate, pattern)
    if (after < before) {
      reasons.push(missingReason)
      checks.push({ id, label, status: 'reject', detail: `減少 (${before} → ${after})` })
    } else {
      checks.push({ id, label, status: 'pass', detail: `保持 (${before} → ${after})` })
    }
  }

  checkReduced('logic:negation', '否定表現', NEGATION, '否定表現が減っています')
  checkReduced('logic:condition', '条件・例外の表現', CONDITION, '条件・例外の表現が減っています')
  for (const [kind, pattern] of Object.entries(OBLIGATION)) {
    checkReduced(`obligation:${kind}`, `${kind}の表現`, pattern, `${kind}の表現が減っています`)
  }
  for (const [kind, pattern] of Object.entries(MODALITY)) {
    checkReduced(`modality:${kind}`, `${kind}の表現`, pattern, `${kind}の表現が減っています（事実か推測かの区別を確認してください）`)
  }
  checkReduced('role:markers', '主体・対象を示す表現', ROLE_MARKERS, '主体・対象を示す表現が減っています')

  if (reasons.length > 0) {
    checks.push({
      id: 'semantic:similarity',
      label: '意味類似度',
      status: 'skipped',
      detail: '保護要素・論理表現の欠落があるため意味評価器は実行しません'
    })
    return { status: 'reject', reasons, score: 0, checks }
  }

  const warnings: string[] = []
  const originalPolite = countOf(original, POLITE)
  const candidatePolite = countOf(candidate, POLITE)
  if ((originalPolite === 0) !== (candidatePolite === 0)) {
    const reason = '丁寧語の有無が変わっています（文体が変わっていないか確認してください）'
    warnings.push(reason)
    checks.push({ id: 'style:politeness', label: '丁寧語の一貫性', status: 'warn', detail: reason })
  } else {
    checks.push({ id: 'style:politeness', label: '丁寧語の一貫性', status: 'pass', detail: '変化なし' })
  }

  const normalizedOriginal = original.trim().length
  if (normalizedOriginal >= 20) {
    const ratio = candidate.trim().length / normalizedOriginal
    if (ratio > 3 || ratio < 0.25) {
      const reason = `文字数が大きく変わっています（元の約${ratio.toFixed(1)}倍）。意味が保たれているか確認してください。`
      warnings.push(reason)
      checks.push({ id: 'style:length', label: '文字数の変化', status: 'warn', detail: reason })
    } else {
      checks.push({ id: 'style:length', label: '文字数の変化', status: 'pass', detail: `約${ratio.toFixed(2)}倍` })
    }
  } else {
    checks.push({ id: 'style:length', label: '文字数の変化', status: 'skipped', detail: '短い候補のため長さ評価を省略' })
  }

  const semantic = evaluateSemantic(
    original,
    candidate,
    options.semanticEvaluator,
    semanticThresholdOf(options)
  )
  checks.push(semantic.check)
  if (semantic.warning !== null) warnings.push(semantic.warning)

  if (warnings.length > 0) {
    return { status: 'warn', reasons: warnings, score: 50, checks }
  }

  return { status: 'pass', reasons: [], score: 100, checks }
}
