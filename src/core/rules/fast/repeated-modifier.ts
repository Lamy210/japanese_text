/**
 * 程度副詞・強調語の重複を検出するルール
 *
 * wording/repeated-modifier: 「非常にとても」「さらにまた」など、
 * 強意語や副詞が隣接して重複している箇所を検出する。
 * 自動修正は行わない (文脈依存のため)。
 *
 * research doc §3.4 RD-07 対応。
 * 本来は lexicon + morph が必須だが、fast tier では regex のみに限定し、
 * 形態素解析統合時に精度向上を図る。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/**
 * 隣接重複を検出する副詞・強調語のペア。
 * 同一語の繰り返しと、異種強調語の重ね掛けを対象とする。
 */
const REPEATED_MODIFIER_PATTERNS: ReadonlyArray<{
  pattern: RegExp
  note: string
}> = [
  // 同一強調語の隣接重複
  {
    pattern: /(非常に)\s*(非常に)/g,
    note: '同一の強調語が連続しています。一方を削除するか、別の表現に置き換えてください。'
  },
  {
    pattern: /(とても)\s*(とても)/g,
    note: '同一の強調語が連続しています。一方を削除するか、別の表現に置き換えてください。'
  },
  {
    pattern: /(かなり)\s*(かなり)/g,
    note: '同一の強調語が連続しています。一方を削除するか、別の表現に置き換えてください。'
  },
  {
    pattern: /(大変)\s*(大変)/g,
    note: '同一の強調語が連続しています。一方を削除するか、別の表現に置き換えてください。'
  },
  // 異種強調語の重ね掛け
  {
    pattern: /(非常に)\s*(とても)/g,
    note: '異なる強調語が重ねて使われています。どちらか一方に絞ってください。'
  },
  {
    pattern: /(とても)\s*(非常に)/g,
    note: '異なる強調語が重ねて使われています。どちらか一方に絞ってください。'
  },
  {
    pattern: /(さらに)\s*(また)/g,
    note: '追加を表す副詞が重ねて使われています。どちらか一方に絞ってください。'
  },
  {
    pattern: /(また)\s*(さらに)/g,
    note: '追加を表す副詞が重ねて使われています。どちらか一方に絞ってください。'
  },
  {
    pattern: /(もっと)\s*(さらに)/g,
    note: '程度の強調と追加が重ねて使われています。どちらか一方に絞ってください。'
  },
  {
    pattern: /(さらに)\s*(もっと)/g,
    note: '追加と程度の強調が重ねて使われています。どちらか一方に絞ってください。'
  }
]

export const repeatedModifierRule: CoreRule = {
  id: 'wording/repeated-modifier',
  category: 'wording',
  tier: 'fast',
  description:
    '「非常にとても」「さらにまた」など、程度副詞・強調語が隣接して重複している箇所を検出します。自動修正は行いません。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const seenSpans = new Set<string>()

    for (const entry of REPEATED_MODIFIER_PATTERNS) {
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
          message: `強調語の重複「${match[0]}」: ${entry.note}`,
          fixKind: 'none'
        })
      }
    }

    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
