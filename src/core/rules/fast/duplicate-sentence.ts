/**
 * 文書内で同じ文がそっくり繰り返されている箇所を検出するルール。
 *
 * コピー＆ペーストの重複などに気づくための決定的ヒューリスティック。
 * 短い相づち（「了解です。」など）や、コード・URL を含む文は誤検出を避けるため対象外。
 * 意図的な繰り返し表現（強調・リフレイン）もあるため info とし、
 * 削除は suggestion としてのみ提示する（自動適用はしない）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'
import { splitSentences } from '../../text/segmenter'

/** 重複とみなす最小の文長（空白除外後） */
const MIN_LENGTH = 12

/** 見出し・リスト・引用・表の行で始まる文は構造として扱い対象外 */
const SKIP_LINE_START = /^[ \t]*(?:#{1,6}[ \t]|[-*+][ \t]|\d+[.)][ \t]|\||>)/

/**
 * 削除後に文脈が壊れる可能性がある接続詞・指示語。
 * 「本日」「次回」のような一般的な語頭を拾わないよう、単独の漢字一文字は含めない。
 */
const CONTEXTUAL_CONNECTOR = /^(?:また|さらに|そして|なお|ただし|しかし|したがって|ゆえに|つまり|すなわち|これ|それ|あれ|どれ|この|その|あの|どの|ここ|そこ|あそこ|こちら|そちら|あちら|上記|下記|前述|後述|上述|下述)/

/**
 * 重複キー比較用に文頭の接続詞を剥がす。
 * 「また、〜」のように接続詞付きで繰り返された文も同一文として扱うため。
 * 剥がした場合は削除候補にできない（接続詞だけが残る）ので fixKind を none にする。
 */
const LEADING_CONNECTOR = /^(?:また|さらに|そして|なお|ただし|しかし|したがって|ゆえに|つまり|すなわち)[、,]\s*/

function normalizeSentence(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}

export const duplicateSentenceRule: CoreRule = {
  id: 'style/duplicate-sentence',
  category: 'style',
  tier: 'fast',
  description: '同じ文が文書内で繰り返されている箇所を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const firstSeen = new Map<string, number>()
    const sentences = splitSentences(ctx.maskedText)

    for (const span of sentences) {
      const masked = ctx.maskedText.slice(span.start, span.end)
      if (masked.includes('\uFFFF')) continue

      const original = ctx.text.slice(span.start, span.end)
      const trimmedStart = original.length - original.trimStart().length
      const trimmedEnd = original.trimEnd().length
      const body = original.slice(trimmedStart, trimmedEnd)
      if (body.length < MIN_LENGTH) continue

      // 行頭の構造マーカー（見出し・リスト等）が付いた文は対象外
      const bodyStart = span.start + trimmedStart
      const lineStart = ctx.text.lastIndexOf('\n', bodyStart - 1) + 1
      const nextNewline = ctx.maskedText.indexOf('\n', bodyStart)
      const line = ctx.maskedText.slice(lineStart, nextNewline === -1 ? undefined : nextNewline)
      if (SKIP_LINE_START.test(line)) continue

      const normalized = normalizeSentence(body)
      const strippedConnector = normalized.replace(LEADING_CONNECTOR, '')
      const hasLeadingConnector = strippedConnector !== normalized
      const key = strippedConnector
      if (key.length < MIN_LENGTH) continue

      const priorStart = firstSeen.get(key)
      if (priorStart === undefined) {
        firstSeen.set(key, span.start + trimmedStart)
        continue
      }

      // 前後の文に接続詞・指示語がある場合は削除で文脈が壊れるため診断のみに留める
      const currentIdx = sentences.findIndex(s => s.start === span.start)
      const hasContextualNeighbor = (() => {
        if (currentIdx < 0) return false
        const prev = currentIdx > 0 ? sentences[currentIdx - 1] : undefined
        const next = currentIdx < sentences.length - 1 ? sentences[currentIdx + 1] : undefined
        for (const neighbor of [prev, next]) {
          if (!neighbor) continue
          const nText = ctx.text.slice(neighbor.start, neighbor.end).trim()
          if (CONTEXTUAL_CONNECTOR.test(nText)) return true
        }
        return false
      })()

      results.push({
        start: span.start + trimmedStart,
        end: span.start + trimmedEnd,
        message: `同じ文が繰り返されています:「${truncate(key, 24)}」。不要な重複か確認してください。`,
        fixKind: hasContextualNeighbor || hasLeadingConnector ? 'none' : 'suggestion',
        replacement: hasContextualNeighbor || hasLeadingConnector ? undefined : ''
      })
    }
    return results
  }
}
