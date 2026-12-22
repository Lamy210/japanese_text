/**
 * 略語の多用ルール
 *
 * style/excessive-abbreviation: 1段落に未定義の略語 (ASCII大文字の頭字語) が
 * 多い場合に、初出時の定義や用語集への登録を促す。
 *
 * 安全側の設計:
 * - 定義済み (括弧内・直後の括弧・「とは」「:」) の略語は数えない
 * - 用語集 (terminology) に登録された表記は数えない
 * - 段落単位で数え、単一の略語の多用ではなく「種類の多さ」を見る
 * - 情報診断のみで自動修正はしない
 */

import type { CoreRule, RawDiagnostic, RuleContext } from '../../types'
import type { TermEntry } from '../../config/schema'
import { isHeadingLine } from '../shared'

/** ASCII大文字で始まる2〜6文字の頭字語。ASCII英数字に隣接する断片は除外 */
const ABBREVIATION = /(?<![A-Za-z0-9_])[A-Z][A-Z0-9]{1,5}(?![A-Za-z0-9_])/g
/** ローマ数字は略語として数えない */
const ROMAN_NUMERAL = /^(?:I{1,3}|IV|V|VI{1,3}|IX|X|XI{1,3}|XII)$/
const OPENERS = new Set(['（', '(', '「', '『', '【', '〔', '〈', '《', '［', '['])
const CLOSERS = new Set(['）', ')', '」', '』', '】', '〕', '〉', '》', '］', ']'])
/** メッセージに列挙する略語の上限 */
const MAX_EXAMPLES = 8

interface Paragraph {
  start: number
  end: number
}

/** コード・見出し・引用・リスト・表を除いた散文段落の範囲 */
function proseParagraphs(ctx: RuleContext): Paragraph[] {
  const paragraphs: Paragraph[] = []
  let start = -1
  let end = -1
  const flush = (): void => {
    if (start >= 0 && end > start) paragraphs.push({ start, end })
    start = -1
    end = -1
  }
  for (let i = 0; i < ctx.lines.length; i++) {
    const raw = ctx.lines[i]!
    const offset = ctx.lineStarts[i]!
    const masked = ctx.maskedText.slice(offset, offset + raw.length)
    const structural =
      raw.trim().length === 0 ||
      /^[\uFFFF\s]+$/u.test(masked) ||
      isHeadingLine(raw) ||
      /^(?: {4,}|\t| {0,3}>| {0,3}[-*+]\s| {0,3}\d+[.)]\s)/u.test(raw) ||
      raw.includes('|')
    if (structural) {
      flush()
      continue
    }
    if (start < 0) start = offset
    end = offset + raw.length
  }
  flush()
  return paragraphs
}

/** 各位置の括弧深さ (括弧の内側 = 定義済みとみなす) */
function parenDepths(text: string): Uint8Array {
  const depths = new Uint8Array(text.length)
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (OPENERS.has(ch)) {
      depths[i] = depth
      depth++
    } else if (CLOSERS.has(ch)) {
      depth = Math.max(0, depth - 1)
      depths[i] = depth
    } else {
      depths[i] = depth
    }
  }
  return depths
}

/** 略語がその場で定義されているか */
function isDefinedOccurrence(text: string, depths: Uint8Array, index: number, length: number): boolean {
  if ((depths[index] ?? 0) > 0) return true
  const after = text.slice(index + length, index + length + 2)
  if (after.startsWith('（') || after.startsWith('(')) return true
  return /^\s*(?:とは|[:：])/u.test(text.slice(index + length, index + length + 5))
}

function isKnownTerm(abbreviation: string, terminology: TermEntry[]): boolean {
  return terminology.some(
    (entry) => entry.preferred === abbreviation || entry.rejected.includes(abbreviation)
  )
}

export function createExcessiveAbbreviationRule(terminology: () => TermEntry[]): CoreRule {
  return {
    id: 'style/excessive-abbreviation',
    category: 'style',
    tier: 'fast',
    description:
      '1段落に未定義の略語 (ASCII大文字の頭字語) が多く現れる場合に、初出時の正式名称の明記や用語集への登録を促します。定義済み・用語集登録済みの略語は対象外です。自動修正は行いません。',
    defaultSeverity: 'info',
    optionDefs: [
      { key: 'max', type: 'number', label: '1段落あたりの未定義略語の上限', defaultValue: 5, min: 2, max: 20 }
    ],
    run: (ctx: RuleContext, setting): RawDiagnostic[] => {
      const requested = setting.options?.max
      const max =
        typeof requested === 'number' && Number.isInteger(requested) && requested >= 2 && requested <= 20
          ? requested
          : 5
      const terms = terminology()
      const results: RawDiagnostic[] = []

      for (const paragraph of proseParagraphs(ctx)) {
        const text = ctx.maskedText.slice(paragraph.start, paragraph.end)
        const depths = parenDepths(text)
        /** 略語 → 未定義の最初の出現位置 */
        const undefinedAt = new Map<string, number>()
        for (const match of text.matchAll(ABBREVIATION)) {
          const abbreviation = match[0]
          const index = match.index
          if (ROMAN_NUMERAL.test(abbreviation)) continue
          if (undefinedAt.has(abbreviation)) continue
          if (isKnownTerm(abbreviation, terms)) continue
          if (isDefinedOccurrence(text, depths, index, abbreviation.length)) continue
          undefinedAt.set(abbreviation, index)
        }
        if (undefinedAt.size <= max) continue

        const ordered = [...undefinedAt.entries()].sort((a, b) => a[1] - b[1])
        const exceeding = ordered[max]!
        const examples = ordered
          .slice(0, MAX_EXAMPLES)
          .map(([abbreviation]) => abbreviation)
          .join('、')
        const suffix = ordered.length > MAX_EXAMPLES ? ' 等' : ''
        results.push({
          start: paragraph.start + exceeding[1],
          end: paragraph.start + exceeding[1] + exceeding[0].length,
          message: `この段落には未定義の略語が${ordered.length}種類あります（${examples}${suffix}）。初出時に正式名称を明記するか、用語集に登録してください。`,
          fixKind: 'none'
        })
      }
      return results
    }
  }
}
