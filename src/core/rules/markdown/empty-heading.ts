/**
 * 見出し記号だけが書かれた空の Markdown 見出しを検出するルール。
 *
 * 「#」や「##   」のように見出し名がない行を報告する。コードフェンス内の
 * 行はマスク済み判定で除外する。自動修正はしない（見出し名を入れるか
 * 見出し自体を削除するかは書き手の判断のため）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const EMPTY_HEADING = /^ {0,3}#{1,6}[ \t]*$/

export const emptyHeadingRule: CoreRule = {
  id: 'markdown/empty-heading',
  category: 'markdown',
  tier: 'fast',
  description: '見出し名がない空の Markdown 見出しを検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (let i = 0; i < ctx.lines.length; i++) {
      const lineStart = ctx.lineStarts[i]!
      if (ctx.maskedText[lineStart] === '\uFFFF') continue
      const line = ctx.lines[i]!
      if (!EMPTY_HEADING.test(line)) continue
      const leading = line.length - line.trimStart().length
      results.push({
        start: lineStart + leading,
        end: lineStart + line.trimEnd().length,
        message: '見出しにテキストがありません。見出し名を入力するか、不要な見出しを削除してください。',
        fixKind: 'none'
      })
    }
    return results
  }
}
