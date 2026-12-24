/**
 * 日付範囲の前後関係が逆になっている箇所を検出するルール。
 *
 * 「2026年12月10日〜2026年12月1日」のように開始日が終了日より後の範囲を
 * 報告する。年月日が両方そろった範囲だけを対象にし、年を省略した範囲や
 * 時刻範囲（日をまたぐ表現があり得る）は誤検出を避けるため対象外とする。
 * 自動修正はしない（書き手がどちらの日付を直すべきか決められないため）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const DATE = '(\\d{4})年(\\d{1,2})月(\\d{1,2})日'
const DATE_RANGE = new RegExp(
  `${DATE}\\s*(?:〜|～|~|－|-|から)\\s*${DATE}`,
  'g'
)

interface ParsedDate {
  readonly year: number
  readonly month: number
  readonly day: number
}

function isValidDate({ year, month, day }: ParsedDate): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

function timestamp({ year, month, day }: ParsedDate): number {
  return Date.UTC(year, month - 1, day)
}

export const reversedDateRangeRule: CoreRule = {
  id: 'style/reversed-date-range',
  category: 'style',
  tier: 'fast',
  description: '開始日が終了日より後になっている日付範囲を検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const pattern = new RegExp(DATE_RANGE.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      const startDate: ParsedDate = {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3])
      }
      const endDate: ParsedDate = {
        year: Number(match[4]),
        month: Number(match[5]),
        day: Number(match[6])
      }
      if (!isValidDate(startDate) || !isValidDate(endDate)) continue
      if (timestamp(startDate) <= timestamp(endDate)) continue
      results.push({
        start: match.index,
        end: match.index + match[0].length,
        message: `日付範囲の開始が終了より後になっています (${match[1]}年${match[2]}月${match[3]}日 → ${match[4]}年${match[5]}月${match[6]}日)。`,
        fixKind: 'none'
      })
    }
    return results
  }
}
