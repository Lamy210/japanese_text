/**
 * 言い換え・修正候補の安全評価。
 *
 * 候補を適用する前に、数値・単位・日付・URL・コード・英字の専門用語・
 * 否定・条件・義務/推奨/任意の区別が失われていないかを機械的に確認する。
 * 意味類似度だけでは意味保持を保証しないため、保護トークンの多重集合比較と
 * 文体・制約表現の減少チェックを組み合わせる。判定は保守的（fail-closed）。
 */
export type RewriteStatus = 'pass' | 'warn' | 'reject'

export interface RewriteEvaluation {
  readonly status: RewriteStatus
  readonly reasons: readonly string[]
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

/** 候補を評価し、保護要素の欠落は reject、削除や大きな長さ変化は warn とする */
export function evaluateRewriteCandidate(original: string, candidate: string): RewriteEvaluation {
  const reasons: string[] = []

  // 削除候補は意図的な操作として「要確認」に留める（重複文の削除など）
  if (candidate.trim() === '') {
    return {
      status: 'warn',
      reasons: ['文全体を削除する修正です。重複や不要な記述か確認してください。']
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

  if (reasons.length > 0) {
    return { status: 'reject', reasons }
  }

  const normalizedOriginal = original.trim().length
  if (normalizedOriginal >= 20) {
    const ratio = candidate.trim().length / normalizedOriginal
    if (ratio > 3 || ratio < 0.25) {
      return {
        status: 'warn',
        reasons: [`文字数が大きく変わっています（元の約${ratio.toFixed(1)}倍）。意味が保たれているか確認してください。`]
      }
    }
  }

  return { status: 'pass', reasons: [] }
}
