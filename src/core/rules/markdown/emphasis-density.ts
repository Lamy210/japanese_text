/**
 * 強調・絵文字の多用を検出するルール
 *
 * markdown/emphasis-density: 太字、斜体、絵文字、感嘆符が多く、
 * 視覚的ノイズになる箇所を検出する。
 * 自動修正は行わない (文脈依存のため)。
 *
 * research doc §3.12 VS-05 対応。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** 強調記法のパターン（太字・斜体・打ち消し線） */
const EMPHASIS_PATTERN = /(?:\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|~~[^~]+~~)/g

/** 絵文字パターン（Unicode Emoji プロパティ） */
const EMOJI_PATTERN = /\p{Emoji_Presentation}/gu

/** 感嘆符の連続または単独使用 */
const EXCLAMATION_PATTERN = /!{2,}|！{2,}/g

/** 段落あたりの強調要素合計の閾値 */
const THRESHOLD_PER_PARAGRAPH = 5

export const emphasisDensityRule: CoreRule = {
  id: 'markdown/emphasis-density',
  category: 'markdown',
  tier: 'fast',
  description:
    '太字、斜体、絵文字、感嘆符が多い段落を検出します。強調の削減や見出し・箇条書きへの置き換えを検討してください。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const lines = ctx.lines
    const lineStarts = ctx.lineStarts

    // 空行で区切られた段落ごとに集計
    let paragraphStart = -1
    let paragraphEnd = -1
    let emphasisCount = 0
    let firstEmphasisLine = -1

    const flushParagraph = () => {
      if (paragraphStart >= 0 && emphasisCount >= THRESHOLD_PER_PARAGRAPH) {
        results.push({
          start: lineStarts[paragraphStart]!,
          end: lineStarts[paragraphEnd]! + (lines[paragraphEnd]?.length ?? 0),
          message: `強調要素が${emphasisCount}件含まれています。強調の削減や、見出し・箇条書きへの構造化を検討してください。`,
          fixKind: 'none'
        })
      }
      paragraphStart = -1
      paragraphEnd = -1
      emphasisCount = 0
      firstEmphasisLine = -1
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      const isBlank = line.trim().length === 0

      if (isBlank) {
        flushParagraph()
        continue
      }

      // コードフェンス内は見出し等の判定に使われないようマスク済みだが、
      // 念のため構造化行もスキップ
      if (/^(?:```|~~~)/.test(line.trim())) {
        flushParagraph()
        continue
      }

      if (paragraphStart < 0) {
        paragraphStart = i
      }
      paragraphEnd = i

      // マスク済みテキストから該当行部分を抽出してカウント
      const lineStart = lineStarts[i]!
      const maskedLine = ctx.maskedText.slice(lineStart, lineStart + line.length)

      const emphMatches = [...maskedLine.matchAll(EMPHASIS_PATTERN)]
      const emojiMatches = [...maskedLine.matchAll(EMOJI_PATTERN)]
      const exclMatches = [...maskedLine.matchAll(EXCLAMATION_PATTERN)]
      const count = emphMatches.length + emojiMatches.length + exclMatches.length

      if (count > 0) {
        emphasisCount += count
        if (firstEmphasisLine < 0) firstEmphasisLine = i
      }
    }

    flushParagraph()
    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
