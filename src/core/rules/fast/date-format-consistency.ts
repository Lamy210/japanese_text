/**
 * 日付表記の混在を検出するルール。
 *
 * 「2026年12月1日」「2026/12/01」「2026-12-01」の3形式のうち2種類以上が
 * 文書内で使われている場合、少数派の日付を報告する。
 * 実在する年月日だけを日付として扱い、桁数の境界を壊す数値列や
 * マスク済みのコード・URL 内は対象外とする。
 * どちらの形式に統一するかは書き手が決めるため、自動修正はしない。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

type DateStyle = 'ja' | 'slash' | 'hyphen'

const STYLE_ORDER: readonly DateStyle[] = ['ja', 'slash', 'hyphen']

const DATE_PATTERN =
  /(?<!\d)(?:(\d{4})年(\d{1,2})月(\d{1,2})日|(\d{4})\/(\d{1,2})\/(\d{1,2})|(\d{4})-(\d{1,2})-(\d{1,2}))(?!\d)/g

function isValidDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

interface Occurrence {
  readonly style: DateStyle
  readonly start: number
  readonly end: number
  readonly text: string
}

export const dateFormatConsistencyRule: CoreRule = {
  id: 'typography/date-format-consistency',
  category: 'typography',
  tier: 'fast',
  description: '日付の表記形式（年月日・スラッシュ・ハイフン）が混在している箇所を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const occurrences: Occurrence[] = []
    const counts = new Map<DateStyle, number>()

    const pattern = new RegExp(DATE_PATTERN.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      const style: DateStyle =
        match[1] !== undefined ? 'ja' : match[4] !== undefined ? 'slash' : 'hyphen'
      const year = Number(match[1] ?? match[4] ?? match[7])
      const month = Number(match[2] ?? match[5] ?? match[8])
      const day = Number(match[3] ?? match[6] ?? match[9])
      if (!isValidDate(year, month, day)) continue
      occurrences.push({
        style,
        start: match.index,
        end: match.index + match[0].length,
        text: match[0]
      })
      counts.set(style, (counts.get(style) ?? 0) + 1)
    }

    if (counts.size < 2) return []

    let majority: DateStyle = STYLE_ORDER[0]!
    let majorityCount = -1
    for (const style of STYLE_ORDER) {
      const count = counts.get(style) ?? 0
      if (count > majorityCount) {
        majority = style
        majorityCount = count
      }
    }
    const majoritySample = occurrences.find((o) => o.style === majority)!.text

    const results: RawDiagnostic[] = []
    for (const occurrence of occurrences) {
      if (occurrence.style === majority) continue
      results.push({
        start: occurrence.start,
        end: occurrence.end,
        message: `日付表記の混在: 「${occurrence.text}」と「${majoritySample}」形式が使われています。文書内で表記を統一してください。`,
        fixKind: 'none'
      })
    }
    return results
  }
}
