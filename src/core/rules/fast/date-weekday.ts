/**
 * 日付と曜日の不一致を検出するルール。
 *
 * 「2026年12月25日（木）」のように日付に曜日を添えた表現は、
 * 日付そのものが正しいか曜日が正しいかを機械的に判定できないため、
 * 自動修正はせず、実際の曜日を示す確認候補のみを出す。
 * 存在しない日付（2月30日など）も同じルールで報告する。
 * マスク済みテキストを走査するためコードやURL内は対象外。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** 年月日 + 括弧内の曜日（「（木）」「(木)」「（木曜）」「（木曜日）」） */
const DATE_WEEKDAY =
  /(\d{4})年(\d{1,2})月(\d{1,2})日\s*[（(]\s*([月火水木金土日])(?:曜日?)?\s*[)）]/g

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const

interface ParsedDate {
  readonly year: number
  readonly month: number
  readonly day: number
}

/** 実在する日付か（2月30日や平年の2月29日を除外する） */
function isValidDate({ year, month, day }: ParsedDate): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

/** その日付の曜日（タイムゾーンに依存しないよう UTC で計算する） */
function weekdayOf({ year, month, day }: ParsedDate): string {
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
}

export const dateWeekdayRule: CoreRule = {
  id: 'style/date-weekday-mismatch',
  category: 'style',
  tier: 'fast',
  description:
    '日付に添えた曜日が実際の曜日と一致しない箇所を検出します（存在しない日付も含む）',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const pattern = new RegExp(DATE_WEEKDAY.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      const parsed: ParsedDate = {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
      }
      const claimed = match[4]!
      const start = match.index
      const end = start + match[0].length

      if (!isValidDate(parsed)) {
        results.push({
          start,
          end,
          message: `「${match[0]}」は存在しない日付です。日付を確認してください。`,
          fixKind: 'none',
        })
        continue
      }

      const actual = weekdayOf(parsed)
      if (actual !== claimed) {
        results.push({
          start,
          end,
          message: `「${match[0]}」の曜日が一致しません。${parsed.year}年${parsed.month}月${parsed.day}日は${actual}曜日です。`,
          fixKind: 'none',
        })
      }
    }
    return results
  },
}
