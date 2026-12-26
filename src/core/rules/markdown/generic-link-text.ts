/**
 * 一般的すぎる Markdown リンクテキストを検出するルール。
 *
 * 「こちら」「ここ」「詳細はこちら」などのリンクテキストは、読み手や
 * スクリーンリーダーがリンク先を判断しにくい。WCAG 2.4.4 (Link Purpose)
 * の考え方に沿って、リンク先の内容が分かる具体的なテキストを促す。
 * コード・URL はマスク済みテキストで除外し、自動修正はしない。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** インラインリンク [text](url) と参照リンク [text][ref] のリンクテキスト部分 */
const INLINE_LINK = /\[([^\]\n]+)\]\([^)\n]*\)/g
const REFERENCE_LINK = /\[([^\]\n]+)\]\[[^\]\n]+\]/g

const GENERIC_TEXTS: ReadonlySet<string> = new Set([
  'こちら',
  'ここ',
  '詳細',
  '詳細はこちら',
  'こちらから',
  'クリック',
  'クリックしてください',
  'リンク',
  'このリンク',
  'もっと見る',
  '続きを読む',
  'url'
])

function normalizeLinkText(text: string): string {
  return text.replace(/[\s\u3000]/g, '').toLowerCase()
}

export const genericLinkTextRule: CoreRule = {
  id: 'markdown/generic-link-text',
  category: 'markdown',
  tier: 'fast',
  description:
    '「こちら」「詳細はこちら」などリンク先が分かりにくい一般的な Markdown リンクテキストを検出します。読み手に内容が伝わる具体的なテキストを促します（自動修正なし）。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const seen = new Set<number>()

    const scan = (pattern: RegExp): void => {
      const regex = new RegExp(pattern.source, pattern.flags)
      let match: RegExpExecArray | null
      while ((match = regex.exec(ctx.maskedText)) !== null) {
        const text = match[1]!
        if (!GENERIC_TEXTS.has(normalizeLinkText(text))) continue
        // 画像 (![alt](url)) は対象外
        if (match.index > 0 && ctx.maskedText[match.index - 1] === '!') continue
        const start = match.index + 1
        if (seen.has(start)) continue
        seen.add(start)
        results.push({
          start,
          end: start + text.length,
          message: `リンクテキスト「${text}」が一般的すぎます。リンク先の内容が分かる具体的なテキストにしてください。`,
          fixKind: 'none'
        })
      }
    }

    scan(INLINE_LINK)
    scan(REFERENCE_LINK)
    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
