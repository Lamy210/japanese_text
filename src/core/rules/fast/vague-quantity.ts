/**
 * あいまいな数量表現ルール
 *
 * style/vague-quantity: 仕様書・要件定義で許容範囲が読み取りにくい概数表現
 * (「約10件」「10件程度」「数十件」等) を検出する。
 * 数値そのものが違反なのではなく、許容範囲・下限上限が不明確である点を
 * 確認候補として情報診断する。書き手が決めるべき事項のため自動修正はしない。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

interface QuantityPattern {
  pattern: RegExp
  note: string
}

const UNIT =
  '(?:件|人|回|日|時間|分|秒|ミリ秒|%|％|円|個|名|倍|文字|行|週間|か月|ヶ月|年)'
const NUMBER = '[0-9０-９]+(?:[.．][0-9０-９]+)?'

const PATTERNS: readonly QuantityPattern[] = [
  {
    pattern: new RegExp(`(?:約|およそ|おおよそ|大体|だいたい)\\s*${NUMBER}\\s*${UNIT}`, 'g'),
    note: '概数「約」の許容範囲が不明確です。仕様では下限・上限または許容値を明記してください。'
  },
  {
    pattern: new RegExp(`${NUMBER}\\s*${UNIT}?\\s*(?:程度|前後|ほど|くらい|ぐらい)`, 'g'),
    note: '「程度」「前後」の許容範囲が不明確です。仕様では下限・上限または許容値を明記してください。'
  },
  {
    pattern: new RegExp(`(?:数十|数百|数千|数万)${UNIT}`, 'g'),
    note: '概数表現の範囲が不明確です。具体的な数値または範囲を明記してください。'
  }
]

interface Candidate {
  start: number
  end: number
  note: string
}

export const vagueQuantityRule: CoreRule = {
  id: 'style/vague-quantity',
  category: 'style',
  tier: 'fast',
  description:
    '仕様書・要件定義で許容範囲が不明確な概数表現 (約10件、10件程度、数十件等) を検出し、下限・上限や許容値の明記を促します。自動修正はしません。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const candidates: Candidate[] = []
    for (const entry of PATTERNS) {
      const regex = new RegExp(entry.pattern.source, entry.pattern.flags)
      let match: RegExpExecArray | null
      while ((match = regex.exec(ctx.maskedText)) !== null) {
        candidates.push({
          start: match.index,
          end: match.index + match[0].length,
          note: entry.note
        })
      }
    }

    // 開始位置の早い順、同じ開始位置なら長いものを優先し、重なる範囲は一方だけ報告する
    candidates.sort((a, b) => a.start - b.start || b.end - a.end)
    const results: RawDiagnostic[] = []
    let lastEnd = -1
    for (const candidate of candidates) {
      if (candidate.start < lastEnd) continue
      lastEnd = candidate.end
      results.push({
        start: candidate.start,
        end: candidate.end,
        message: `あいまいな数量表現「${ctx.maskedText.slice(candidate.start, candidate.end)}」: ${candidate.note}`,
        fixKind: 'none'
      })
    }
    return results
  }
}
