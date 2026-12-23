/**
 * 順序付きリストの項番ルール (markdown/ordered-list-numbering)
 *
 * 連続する番号付きリスト項目で項番が飛んでいる箇所 (例: 1, 2, 4) を検出する。
 * すべて「1.」で書くスタイルや、番号を振り直す意図的な再開 (1,2,3,1,2)、
 * 同じ番号の繰り返しは誤検出しないよう対象外とする。
 * コードブロック内はマスク済みのため検査対象外。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** 番号付きリスト項目 (最大3スペースのインデント + 数字 + . か ) + 空白) */
const LIST_ITEM = /^( {0,3})(\d{1,9})([.)])(\s+)/

interface ListState {
  readonly indent: string
  readonly delimiter: string
  readonly number: number
  readonly lineIndex: number
}

export const orderedListNumberingRule: CoreRule = {
  id: 'markdown/ordered-list-numbering',
  category: 'markdown',
  tier: 'fast',
  description:
    '番号付きリストの項番が飛んでいる箇所を検出します (例: 1, 2, 4)。番号を振り直すか、意図した欠番か確認してください。',
  defaultSeverity: 'warning',
  run: (ctx): RawDiagnostic[] => {
    const results: RawDiagnostic[] = []
    let current: ListState | null = null

    for (let i = 0; i < ctx.lines.length; i++) {
      const rawLine = ctx.lines[i]
      const lineStart = ctx.lineStarts[i]
      // マスク済み (コードブロック等) の行は対象外
      if (ctx.maskedText[lineStart] === '\uFFFF') {
        current = null
        continue
      }
      const m = LIST_ITEM.exec(rawLine)
      if (m === null) {
        current = null
        continue
      }
      const indent = m[1]
      const number = Number(m[2])
      const delimiter = m[3]
      const markerStart = lineStart + indent.length
      const markerEnd = markerStart + m[2].length + delimiter.length

      // 同じインデント・区切り記号の直前の項目だけを同じリストとみなす
      if (
        current !== null &&
        current.lineIndex === i - 1 &&
        current.indent === indent &&
        current.delimiter === delimiter &&
        number > current.number + 1
      ) {
        results.push({
          start: markerStart,
          end: markerEnd,
          message: `項番が飛んでいます (${current.number} → ${number})。番号を振り直すか、意図した欠番か確認してください。`,
        })
      }
      current = { indent, delimiter, number, lineIndex: i }
    }
    return results
  },
}
