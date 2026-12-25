/**
 * Markdown 表の本文行にある空のセルを検出するルール。
 *
 * ヘッダー行と区切り行（---）の直後に続く表の本文行だけを対象とし、
 * 値の入れ忘れがないか確認を促す。エスケープされた \| は区切りとして
 * 扱わない。マスク済みのコード・引用は対象外。
 * 空のセルが意図的（「なし」の省略など）な場合もあるため info とし、
 * 自動修正はしない。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const SEPARATOR_ROW = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/

interface CellSpan {
  /** 行頭からの相対オフセット（セル内容の開始） */
  readonly start: number
  /** 行頭からの相対オフセット（セル内容の終了） */
  readonly end: number
  readonly text: string
}

/** 1行をエスケープされていない | でセルに分割する */
function parseCells(line: string): CellSpan[] {
  const segments: Array<{ start: number; end: number }> = []
  let segmentStart = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === '|') {
      segments.push({ start: segmentStart, end: i })
      segmentStart = i + 1
    }
  }
  segments.push({ start: segmentStart, end: line.length })

  // 先頭・末尾のパイプ由来の空セグメントを除く
  const first = segments[0]
  if (first !== undefined && line[first.end] === '|' && line.slice(first.start, first.end).trim() === '') {
    segments.shift()
  }
  const last = segments[segments.length - 1]
  if (
    last !== undefined &&
    segments.length > 0 &&
    last.start > 0 &&
    line[last.start - 1] === '|' &&
    line.slice(last.start, last.end).trim() === ''
  ) {
    segments.pop()
  }

  return segments.map((segment) => {
    const raw = line.slice(segment.start, segment.end)
    const trimmedStart = raw.length - raw.trimStart().length
    const trimmedEnd = raw.trimEnd().length
    return {
      start: segment.start + trimmedStart,
      end: segment.start + trimmedEnd,
      text: raw.slice(trimmedStart, trimmedEnd)
    }
  })
}

export const emptyTableCellRule: CoreRule = {
  id: 'markdown/empty-table-cell',
  category: 'markdown',
  tier: 'fast',
  description: 'Markdown表の本文行にある空のセルを検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (let i = 1; i < ctx.lines.length; i++) {
      const header = ctx.lines[i - 1]!
      const line = ctx.lines[i]!
      if (!header.includes('|') || !SEPARATOR_ROW.test(line)) continue
      if (ctx.maskedText[ctx.lineStarts[i - 1]!] === '\uFFFF') continue
      if (header.trimStart().startsWith('>')) continue

      let bodyRow = 1
      for (let j = i + 1; j < ctx.lines.length; j++) {
        const row = ctx.lines[j]!
        const lineStart = ctx.lineStarts[j]!
        if (row.trim() === '' || !row.includes('|')) break
        if (ctx.maskedText[lineStart] === '\uFFFF' || row.trimStart().startsWith('>')) break
        const cells = parseCells(row)
        for (let c = 0; c < cells.length; c++) {
          const cell = cells[c]!
          if (cell.text !== '') continue
          results.push({
            start: lineStart + cell.start,
            end: lineStart + cell.end,
            message: `表のセルが空です (${bodyRow}行目・${c + 1}列目)。値の入れ忘れがないか確認してください。`,
            fixKind: 'none'
          })
        }
        bodyRow++
      }
    }
    return results
  }
}
