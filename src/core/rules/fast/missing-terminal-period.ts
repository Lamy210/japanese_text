/**
 * 文末の句点ルール
 *
 * style/missing-terminal-period: 段落の最終行が句点で終わっていない散文を検出し、
 * 句点を付けた文を Suggestion として提示する。
 *
 * 安全側の設計:
 * - 空行で区切られたまとまりの最終行だけを見る (折り返しの途中の行を誤検出しない)
 * - 見出し・リスト・引用・表・コード・HTML・水平線は対象外
 * - ひらがなを含み、一定の長さ以上ある行だけを散文とみなす
 * - 句点・読点・閉じ括弧・記号などで終わる行は対象外 (引用やラベル)
 * - 自動修正はせず、ユーザーが適用する Suggestion のみ
 */

import type { CoreRule, RawDiagnostic } from '../../types'

/** 散文として扱う最小文字数 */
const MIN_LENGTH = 10
/** 文末として許容する文字 (句点・読点・閉じ括弧・記号など) */
const TERMINAL_OK = /[。．.、，,！？!?…‥：:；;｜|()（）\[\]［］{}｝「」『』【】〔〕《》〈〉"'`*_~\-–—=＝/→←]/u
/** 著者の散文でない行 (見出し・リスト・引用・表・コード・HTML・水平線) */
const STRUCTURAL =
  /^(?: {4,}|\t| {0,3}>| {0,3}#{1,6}(?:[ \t]|$)| {0,3}[-*+][ \t]| {0,3}\d+[.)][ \t]| {0,3}\[[ xX]\][ \t]| {0,3}\|| {0,3}<\w| {0,3}`{3}| {0,3}~{3}| {0,3}(?:[-*_=][ \t]*){3,}$)/u
/** 散文を示すひらがな */
const HIRAGANA = /[ぁ-ゖ]/u

/** 段落最終行として句点を付けるべき散文か (マスク済み行で判定) */
function needsPeriod(maskedLine: string): boolean {
  const trimmed = maskedLine.replace(/\s+$/u, '')
  if (trimmed.length < MIN_LENGTH) return false
  if (!HIRAGANA.test(trimmed)) return false
  const last = trimmed[trimmed.length - 1]!
  // コード・URLのマスク、または句読点・括弧・記号で終わる行は対象外
  if (last === '\uFFFF' || TERMINAL_OK.test(last)) return false
  return true
}

export const missingTerminalPeriodRule: CoreRule = {
  id: 'style/missing-terminal-period',
  category: 'style',
  tier: 'fast',
  defaultSeverity: 'info',
  description:
    '段落の末尾が句点(。)で終わっていない散文を検出し、句点を付けた文をSuggestionとして提示します。見出し・リスト・引用・表・コード・HTML・水平線、および短すぎる行や括弧・記号で終わる行は対象外とし、自動修正はしません。',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []

    for (let i = 0; i < ctx.lines.length; i++) {
      const line = ctx.lines[i]!
      const next = ctx.lines[i + 1]
      // 空行で区切られたまとまりの最終行だけを対象にする
      if (next !== undefined && next.trim() !== '') continue
      if (line.trim().length === 0) continue
      if (STRUCTURAL.test(line)) continue

      const offset = ctx.lineStarts[i]!
      const maskedLine = ctx.maskedText.slice(offset, offset + line.length)
      if (!needsPeriod(maskedLine)) continue

      const leading = line.length - line.trimStart().length
      const trailing = line.length - line.trimEnd().length
      const start = offset + leading
      const end = offset + line.length - trailing
      const original = ctx.text.slice(start, end)
      results.push({
        start,
        end,
        message: '段落の末尾に句点(。)がありません。文を完結させる場合は句点を付けてください。',
        fixKind: 'suggestion',
        replacement: `${original}。`
      })
    }

    return results
  }
}
