/**
 * 閉じられていない Markdown コードフェンスを検出するルール。
 *
 * 閉じ忘れたフェンスがあると、それ以降の本文がすべてコード扱いになり、
 * 校正やプレビューが意図しない結果になる。開始行の位置で warning を出す。
 * 開始と終了は同じ文字（` または ~）で、終了側の長さが開始以上なら閉じる。
 * 自動修正はしない（終了位置は書き手が決めるため）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/

export const unclosedCodeFenceRule: CoreRule = {
  id: 'markdown/unclosed-code-fence',
  category: 'markdown',
  tier: 'fast',
  description: '閉じられていないコードフェンスがある箇所を検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    let open: { char: string; length: number; lineIndex: number } | null = null

    for (let i = 0; i < ctx.lines.length; i++) {
      const line = ctx.lines[i]!
      const match = FENCE.exec(line)
      if (open === null) {
        // バッククォートのフェンスは info string にバッククォートを含められない
        if (match === null) continue
        const marker = match[2]!
        if (marker[0] === '`' && match[3]!.includes('`')) continue
        open = { char: marker[0]!, length: marker.length, lineIndex: i }
      } else if (match !== null) {
        const marker = match[2]!
        // 終了フェンスは同じ文字で開始以上の長さ、後ろは空白のみ
        if (marker[0] === open.char && marker.length >= open.length && match[3]!.trim() === '') {
          open = null
        }
      }
    }

    if (open === null) return []
    const line = ctx.lines[open.lineIndex]!
    const lineStart = ctx.lineStarts[open.lineIndex]!
    const leading = line.length - line.trimStart().length
    const end = lineStart + line.trimEnd().length
    const fence = line.trim().slice(0, open.length)
    return [
      {
        start: lineStart + leading,
        end,
        message: `コードフェンスが閉じられていません。対応する終了フェンス「${fence}」を追加してください。`,
        fixKind: 'none'
      }
    ]
  }
}
