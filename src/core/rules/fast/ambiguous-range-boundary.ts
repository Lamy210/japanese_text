/**
 * 範囲・境界の曖昧さを検出するルール
 *
 * style/ambiguous-range-boundary: 「以上」「以下」「前後」「最大」「程度」などの
 * 境界語と数値の組み合わせにおいて、単位や基準値が不明確な箇所を検出する。
 * 自動修正は行わない (文脈依存のため)。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

const NUMBER = '[0-9０-９]+(?:[.．][0-9０-９]+)?'

/**
 * 境界語とその説明のエントリ
 * pattern: 数値と境界語の組み合わせにマッチする正規表現
 * note: 診断メッセージ
 */
const ENTRIES: ReadonlyArray<{
  pattern: RegExp
  note: string
}> = [
  // 「10以上」「100以下」は技術文書で頻出かつ単位が自明な場合が多いため、
  // このルールでは扱わない。「前後」「くらい」などの近似表現と「最大/最小」に限定する。
  {
    // 「10前後」「5くらい」など。近似表現で基準が曖昧
    pattern: new RegExp(`(${NUMBER})\\s*(前後|くらい|ぐらい|程度|ほど)`, 'g'),
    note: '近似表現が使われていますが、許容範囲や基準が不明確です。具体的な数値範囲または測定条件を記述してください。'
  },
  {
    // 「最大10」「最小5」など。上限/下限の条件が不明確
    pattern: new RegExp(`(最大|最小|最高|最低)\\s*(${NUMBER})`, 'g'),
    note: '上限または下限が指定されていますが、適用条件や例外が不明確です。どのような状況での値かを明記してください。'
  }
]

export const ambiguousRangeBoundaryRule: CoreRule = {
  id: 'style/ambiguous-range-boundary',
  category: 'style',
  tier: 'fast',
  description:
    '数値と境界語 (以上、以下、前後、最大等) の組み合わせにおいて、単位・基準・適用条件が不明確な箇所を検出します。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const seenSpans = new Set<string>()

    for (const entry of ENTRIES) {
      const re = new RegExp(entry.pattern.source, entry.pattern.flags)
      let match: RegExpExecArray | null
      while ((match = re.exec(ctx.maskedText)) !== null) {
        const start = match.index
        const end = start + match[0].length
        const span = `${start}:${end}`
        if (seenSpans.has(span)) continue
        seenSpans.add(span)

        results.push({
          start,
          end,
          message: `曖昧な範囲・境界「${match[0]}」: ${entry.note}`,
          fixKind: 'none'
        })
      }
    }

    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
