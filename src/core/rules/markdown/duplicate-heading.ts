/**
 * 同じ階層に重複した Markdown 見出しを検出するルール。
 *
 * 親見出し配下の兄弟見出しのうち、同じ見出し名が2回以上現れる場合に
 * 2回目以降を報告する。別の親の下にある同名見出しは正常として扱い、
 * コードフェンス内の見出し行は対象外とする（マスク済みの行を飛ばす）。
 * 自動修正はしない（統合するか改名するかは書き手の判断のため）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/

/** 見出し文字列から末尾の閉じ # を除いて正規化する */
function normalizeHeadingText(raw: string | undefined): string {
  if (raw === undefined) return ''
  return raw.replace(/[ \t]+#+[ \t]*$/, '').trim()
}

export const duplicateHeadingRule: CoreRule = {
  id: 'markdown/duplicate-heading',
  category: 'markdown',
  tier: 'fast',
  description: '同じ階層に見出し名が重複している箇所を検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    // 現在の見出しパス（祖先見出しの「レベル:名前」の並び）
    const stack: Array<{ level: number; text: string }> = []
    const seen = new Map<string, number>()

    for (let i = 0; i < ctx.lines.length; i++) {
      const lineStart = ctx.lineStarts[i]!
      if (ctx.maskedText[lineStart] === '\uFFFF') continue
      const line = ctx.lines[i]!
      const match = HEADING.exec(line)
      if (match === null) continue
      const level = match[1]!.length
      const text = normalizeHeadingText(match[2])
      if (text === '') continue

      while (stack.length > 0 && stack[stack.length - 1]!.level >= level) stack.pop()
      const parentPath = stack.map((h) => `${h.level}:${h.text}`).join('>')
      const key = `${parentPath}|${level}|${text}`
      const firstLine = seen.get(key)
      if (firstLine === undefined) {
        seen.set(key, i)
      } else {
        const leading = line.length - line.trimStart().length
        results.push({
          start: lineStart + leading,
          end: lineStart + line.trimEnd().length,
          message: `見出し「${text}」が同じ階層に重複しています (${firstLine + 1}行目と重複)。見出し名を区別するか統合してください。`,
          fixKind: 'none'
        })
      }
      stack.push({ level, text })
    }
    return results
  }
}
