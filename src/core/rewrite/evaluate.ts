/**
 * 言い換え・修正候補の安全評価。
 *
 * 候補を適用する前に、数値・単位・日付・URL・コード・英字の専門用語・
 * 否定・条件・義務/推奨/任意の区別・推測/断定・主体/対象が失われていないかを
 * 機械的に確認する。意味類似度だけでは意味保持を保証しないため、保護トークンの
 * 多重集合比較と文体・制約表現の減少チェックを組み合わせる。判定は保守的（fail-closed）。
 */
export type RewriteStatus = 'pass' | 'warn' | 'reject'

export interface RewriteEvaluation {
  readonly status: RewriteStatus
  readonly reasons: readonly string[]
  /** 候補ランキング用スコア (pass=100, warn=50, reject=0) */
  readonly score: number
}

export interface RewriteEvaluationOptions {
  /** ルール固有の理由メッセージを選ぶための任意コンテキスト */
  readonly ruleId?: string
}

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

/** 候補を評価し、保護要素の欠落は reject、文体差・削除・大きな長さ変化は warn とする */
export function evaluateRewriteCandidate(
  original: string,
  candidate: string,
  options: RewriteEvaluationOptions = {}
): RewriteEvaluation {
  const reasons: string[] = []

  // 削除候補は意図的な操作として「要確認」に留める（重複文の削除など）
  if (candidate.trim() === '') {
    return {
      status: 'warn',
      reasons: [deletionReason(options.ruleId)],
      score: 50
    }
  }

  for (const rule of TOKEN_RULES) {
    const missing = missingTokens(original, candidate, rule.pattern, rule.kind)
    if (missing.length > 0) {
      reasons.push(`${rule.kind}が保持されていません: ${missing.slice(0, 3).join('、')}`)
    }
  }

  if (countOf(candidate, NEGATION) < countOf(original, NEGATION)) {
    reasons.push('否定表現が減っています')
  }
  if (countOf(candidate, CONDITION) < countOf(original, CONDITION)) {
    reasons.push('条件・例外の表現が減っています')
  }
  for (const [kind, pattern] of Object.entries(OBLIGATION)) {
    if (countOf(candidate, pattern) < countOf(original, pattern)) {
      reasons.push(`${kind}の表現が減っています`)
    }
  }
  for (const [kind, pattern] of Object.entries(MODALITY)) {
    if (countOf(candidate, pattern) < countOf(original, pattern)) {
      reasons.push(`${kind}の表現が減っています（事実か推測かの区別を確認してください）`)
    }
  }
  if (countOf(candidate, ROLE_MARKERS) < countOf(original, ROLE_MARKERS)) {
    reasons.push('主体・対象を示す表現が減っています')
  }

  if (reasons.length > 0) {
    return { status: 'reject', reasons, score: 0 }
  }

  const warnings: string[] = []
  const originalPolite = countOf(original, POLITE)
  const candidatePolite = countOf(candidate, POLITE)
  if ((originalPolite === 0) !== (candidatePolite === 0)) {
    warnings.push('丁寧語の有無が変わっています（文体が変わっていないか確認してください）')
  }

  const normalizedOriginal = original.trim().length
  if (normalizedOriginal >= 20) {
    const ratio = candidate.trim().length / normalizedOriginal
    if (ratio > 3 || ratio < 0.25) {
      warnings.push(`文字数が大きく変わっています（元の約${ratio.toFixed(1)}倍）。意味が保たれているか確認してください。`)
    }
  }

  if (warnings.length > 0) {
    return { status: 'warn', reasons: warnings, score: 50 }
  }

  return { status: 'pass', reasons: [], score: 100 }
}
