/**
 * 数値範囲の下限と上限が逆になっている箇所を検出するルール。
 *
 * 「20以上10以下」「10以上10未満」のように、範囲として成立しない
 * 「以上・超」と「未満・以下」の組み合わせを報告する。
 * 数値の比較だけで判定でき誤検出が少ない一方、書き手がどちらの値を
 * 直すべきかは決められないため fixKind は none とする。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const NUMBER = '([0-9０-９]+(?:[.．][0-9０-９]+)?)'
const RANGE = new RegExp(`${NUMBER}\\s*(以上|超)\\s*${NUMBER}\\s*(未満|以下)`, 'g')

function parseNumber(raw: string): number {
  const normalized = raw
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/．/g, '.')
  return Number(normalized)
}

export const reversedNumberRangeRule: CoreRule = {
  id: 'style/reversed-number-range',
  category: 'style',
  tier: 'fast',
  description: '数値範囲の下限が上限と矛盾している箇所を検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const pattern = new RegExp(RANGE.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      const lower = parseNumber(match[1]!)
      const lowerOp = match[2]!
      const upper = parseNumber(match[3]!)
      const upperOp = match[4]!
      if (!Number.isFinite(lower) || !Number.isFinite(upper)) continue

      const lowerInclusive = lowerOp === '以上'
      const upperInclusive = upperOp === '以下'
      // 下限が上限より大きい、または同じ値で端点が閉じていない場合は範囲が空
      const invalid =
        lower > upper ||
        (lower === upper && !(lowerInclusive && upperInclusive))
      if (!invalid) continue

      results.push({
        start: match.index,
        end: match.index + match[0].length,
        message:
          lower > upper
            ? `数値範囲の下限が上限を超えています (${match[1]}${lowerOp} ${match[3]}${upperOp})。`
            : `数値範囲が空になっています (${match[1]}${lowerOp} ${match[3]}${upperOp})。`,
        fixKind: 'none'
      })
    }
    return results
  }
}
