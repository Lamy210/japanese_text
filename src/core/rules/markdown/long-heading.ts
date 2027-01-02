/**
 * 長すぎる見出しを検出するルール
 *
 * markdown/long-heading: 見出しが長く、目次やアウトラインで
 * 要点をつかみにくい箇所を検出する。
 * 自動修正は行わない (短縮方針は書き手の判断のため)。
 *
 * research doc §3.12 VS-06 対応。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

/** 見出し行のパターン（ATX 形式） */
const HEADING_PATTERN = /^( {0,3})(#{1,6})[ \t]+(.+?)\s*$/

/** 見出しテキストの最大推奨文字数 */
const MAX_HEADING_LENGTH = 40

export const longHeadingRule: CoreRule = {
  id: 'markdown/long-heading',
  category: 'markdown',
  tier: 'fast',
  description:
    '長い Markdown 見出しを検出します。目次やアウトラインで要点が伝わるよう、短縮や副題への分割を検討してください。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []

    for (let i = 0; i < ctx.lines.length; i++) {
      const line = ctx.lines[i]!
      const lineStart = ctx.lineStarts[i]!

      // マスク済み（コードフェンス内など）は除外
      if (ctx.maskedText[lineStart] === '\uFFFF') continue

      const match = HEADING_PATTERN.exec(line)
      if (match === null) continue

      const headingText = match[3]!
      // インライン強調・リンク等を除去した純テキスト長を算出
      const plainText = headingText
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/_([^_]+)_/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim()

      if (plainText.length > MAX_HEADING_LENGTH) {
        // 見出しマーカー（##）の開始位置から行末までを診断範囲とする
        const leadingSpaces = match[1]!.length
        results.push({
          start: lineStart + leadingSpaces,
          end: lineStart + line.trimEnd().length,
          message: `見出しが${plainText.length}文字あります（推奨${MAX_HEADING_LENGTH}文字以内）。短縮するか、副題に分割することを検討してください。`,
          fixKind: 'none'
        })
      }
    }

    return results
  }
}
