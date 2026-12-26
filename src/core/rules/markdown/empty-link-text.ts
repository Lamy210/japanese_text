/**
 * テキストが空の Markdown リンクを検出するルール。
 *
 * `[](https://example.com)` や `[  ](url)` のようにリンクテキストが空だと、
 * 読み手にはリンクの存在や行き先が分からない。画像 (`![](url)`) は
 * 装飾用途もあるため対象外とする。コードや URL はマスク済みテキストで除外する。
 * 自動修正はしない（どんなテキストを入れるかは書き手が決めるため）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** 空または空白のみのリンクテキスト: [](url) と [][ref] の両方 */
const EMPTY_LINK_TEXT = /\[[ \t\u3000]*\](?=\(|\[)/g

export const emptyLinkTextRule: CoreRule = {
  id: 'markdown/empty-link-text',
  category: 'markdown',
  tier: 'fast',
  description: 'テキストが空の Markdown リンクを検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const pattern = new RegExp(EMPTY_LINK_TEXT.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      // 画像 (![](...)) は装飾用途があるため対象外
      if (match.index > 0 && ctx.maskedText[match.index - 1] === '!') continue
      results.push({
        start: match.index,
        end: match.index + match[0].length,
        message: 'リンクのテキストが空です。読み手に内容が伝わるテキストを設定してください。',
        fixKind: 'none'
      })
    }
    return results
  }
}
