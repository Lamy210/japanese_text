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

    for (const span of splitSentences(ctx.maskedText)) {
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

      const key = normalizeSentence(body)
      if (key.length < MIN_LENGTH) continue

      const priorStart = firstSeen.get(key)
      if (priorStart === undefined) {
        firstSeen.set(key, span.start + trimmedStart)
        continue
      }

      results.push({
        start: span.start + trimmedStart,
        end: span.start + trimmedEnd,
        message: `同じ文が繰り返されています:「${truncate(key, 24)}」。不要な重複か確認してください。`,
        fixKind: 'suggestion',
        replacement: ''
      })
    }
    return results
  }
}
