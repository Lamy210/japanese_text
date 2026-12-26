/**
 * 未完了のチェックボックス（Markdown のタスクリスト `- [ ]`）を検出するルール。
 *
 * 作業中のメモでは未チェック項目が残っているのが自然なため info のみとし、
 * 公開前の確認材料として報告する。完了済みの `[x]` / `[X]` は対象外。
 * コードブロック・インラインコード内はマスク済みテキストで判定する。
 * 自動修正はしない（完了したかどうかは機械が判定できない）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const TASK_OPEN = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+\[ \](?:[ \t].*)?$/

function snippet(text: string): string {
  const trimmed = text.trim()
  return trimmed.length <= 20 ? trimmed : `${trimmed.slice(0, 20)}…`
}

export const uncheckedTaskItemRule: CoreRule = {
  id: 'markdown/unchecked-task-item',
  category: 'markdown',
  tier: 'fast',
  description: '未完了のチェックボックス（- [ ]）を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (let i = 0; i < ctx.lines.length; i++) {
      const lineStart = ctx.lineStarts[i]!
      if (ctx.maskedText[lineStart] === '\uFFFF') continue
      const line = ctx.lines[i]!
      if (!TASK_OPEN.test(line)) continue
      const marker = line.indexOf('[ ]')
      if (marker === -1) continue
      const itemText = line.slice(marker + 3)
      results.push({
        start: lineStart + marker,
        end: lineStart + marker + 3,
        message: `未完了のチェックボックスがあります:「${snippet(itemText)}」。完了したら [x] に更新するか、項目を削除してください。`,
        fixKind: 'none'
      })
    }
    return results
  }
}
