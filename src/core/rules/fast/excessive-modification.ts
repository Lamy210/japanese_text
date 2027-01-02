/**
 * 修飾語・形容詞の過剰を検出するルール
 *
 * style/excessive-modification: 「非常に」「とても」「大きな」などの
 * 修飾語が一文に多く含まれ、主張がぼやける箇所を検出する。
 * 自動修正は行わない (文脈依存のため)。
 *
 * research doc §3.9 DN-06 対応。
 * 本来は morph + metric が必須だが、fast tier では regex のみに限定し、
 * 形態素解析統合時に精度向上を図る。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/**
 * 程度副詞・強調語のパターン。
 * 同一文中での出現回数をカウントし、閾値超過で診断を出す。
 */
const MODIFIER_PATTERN = /(?:非常に|とても|かなり|大変|すごく|極めて|著しく|大幅に|大きく|小さく|少し|やや|もっと|さらに|特に|特別に|格別に|異常に|過度に|過剰に)/g

/** 一文あたりの修飾語出現数の閾値。これ以上で info 診断を出す */
const THRESHOLD = 3

/** 文の区切りパターン（句点・改行・見出し・リスト等を除いた本文のみ対象） */
const SENTENCE_BOUNDARY = /[^。！？!?\n]+[。！？!?]?/g

export const excessiveModificationRule: CoreRule = {
  id: 'style/excessive-modification',
  category: 'style',
  tier: 'fast',
  description:
    '「非常に」「とても」などの修飾語が一文に多く含まれる箇所を検出します。主張がぼやけていないか確認してください。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const text = ctx.maskedText

    for (const sentenceMatch of text.matchAll(SENTENCE_BOUNDARY)) {
      const sentence = sentenceMatch[0]
      if (!sentence || sentence.trim().length === 0) continue

      // Markdown 構造行・引用・表・コードは除外
      const trimmed = sentence.trim()
      if (/^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~)/.test(trimmed)) continue

      const modifiers = [...sentence.matchAll(MODIFIER_PATTERN)]
      if (modifiers.length >= THRESHOLD) {
        const start = sentenceMatch.index!
        const end = start + sentence.length
        const words = modifiers.map(m => m[0]).join('、')
        results.push({
          start,
          end,
          message: `修飾語が${modifiers.length}回使われています（${words}）。具体的な数値や根拠への置き換えを検討してください。`,
          fixKind: 'none'
        })
      }
    }

    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
