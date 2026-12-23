/**
 * Markdown テーブルの列数不一致を検出するルール。
 *
 * ヘッダー行と区切り行 (---) が揃っているテーブルだけを対象にし、
 * 本文行のセル数がヘッダーと異なる場合に警告する。
 * セル内のエスケープされたパイプ (\\|) は区切りとして扱わない。
 * マスク済み行 (コードブロック等) と引用内の行は対象外。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** 行中のパイプ数・セル数の計算に使う（エスケープされた \\| は区切らない） */
const CELL_SEPARATOR = /(?<!\\)\|/

/** 区切り行: | --- | :---: | など */
const SEPARATOR_ROW = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/

/** 行がテーブル行らしいか（パイプを含む） */
function isTableRow(line: string): boolean {
  return line.includes('|')
}

/** 前後のパイプを除いてセル数を数える */
function cellCount(line: string): number {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split(CELL_SEPARATOR).length
}

export const tableColumnsRule: CoreRule = {
  id: 'markdown/table-columns',
  category: 'markdown',
  tier: 'fast',
  description: 'Markdownテーブルの行ごとの列数がヘッダーと一致しない箇所を検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const lines = ctx.lines
    for (let i = 1; i < lines.length; i++) {
      const header = lines[i - 1]!
      const separator = lines[i]!
      // ヘッダー + 区切り行の組だけをテーブルの開始とみなす
      if (!isTableRow(header) || !SEPARATOR_ROW.test(separator)) continue
      // マスク済み (コードブロック等) は対象外
      if (ctx.maskedText[ctx.lineStarts[i - 1]!] === '\uFFFF') continue
      // 引用内のテーブルは構造が異なるため対象外
      if (/^\s*>/.test(header)) continue

      const expected = cellCount(header)
      for (let j = i + 1; j < lines.length; j++) {
        const line = lines[j]!
        if (line.trim().length === 0 || !isTableRow(line)) break
        if (ctx.maskedText[ctx.lineStarts[j]!] === '\uFFFF') break
        const actual = cellCount(line)
        if (actual === expected) continue
        const lineStart = ctx.lineStarts[j]!
        const leading = line.length - line.trimStart().length
        results.push({
          start: lineStart + leading,
          end: lineStart + line.trimEnd().length,
          message: `表の列数が一致しません (ヘッダー ${expected} 列, この行 ${actual} 列)。`,
          fixKind: 'none',
        })
      }
    }
    return results
  },
}
