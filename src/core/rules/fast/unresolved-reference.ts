/**
 * 参照先が見つからない指示語の検出ルール。
 *
 * 「上記の」「前述の」は前に、「以下の」「下記の」は後に参照できる内容が必要。
 * 文書の先頭/末尾にしか出現しない場合だけを報告する決定的ヒューリスティック。
 * 実際の参照先がどれかを係り受け解析なしで決めることはできないため、
 * info のみ・自動修正なし。
 */
import type { CoreRule, RawDiagnostic } from '../../types'
import { isHeadingLine } from '../shared'

/** 前に参照先が必要な語 */
const BACKWARD = /(?:上記|前述|上述|前記|先述|既述)(?:の|した|して)/g

/** 後に参照先が必要な語 */
const FORWARD = /(?:以下|下記)(?:の|に|を)/g

export const unresolvedReferenceRule: CoreRule = {
  id: 'style/unresolved-reference',
  category: 'style',
  tier: 'fast',
  description: '「上記」「以下」などの参照先が文書内に見つからない箇所を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const lines = ctx.lines

    /** 見出しを除く実質的な内容が前にあるか */
    const hasContentBefore = (index: number): boolean => {
      for (let i = 0; i < index; i++) {
        const line = lines[i]!
        if (line.trim().length > 0 && !isHeadingLine(line)) return true
      }
      return false
    }

    /** 実質的な内容が後にあるか */
    const hasContentAfter = (index: number): boolean => {
      for (let i = index + 1; i < lines.length; i++) {
        if (lines[i]!.trim().length > 0) return true
      }
      return false
    }

    for (let i = 0; i < lines.length; i++) {
      const lineStart = ctx.lineStarts[i]!
      // コードブロック内などマスク済みの行は対象外
      if (ctx.maskedText[lineStart] === '\uFFFF') continue
      const line = lines[i]!
      const maskedLine = ctx.maskedText.slice(lineStart, lineStart + line.length)

      for (const [pattern, needsFollowing] of [
        [BACKWARD, false],
        [FORWARD, true],
      ] as const) {
        const regex = new RegExp(pattern.source, 'g')
        let match: RegExpExecArray | null
        while ((match = regex.exec(maskedLine)) !== null) {
          const resolved = needsFollowing ? hasContentAfter(i) : hasContentBefore(i)
          if (resolved) continue
          results.push({
            start: lineStart + match.index,
            end: lineStart + match.index + match[0].length,
            message: `「${match[0]}」の参照先が見つかりません。${needsFollowing ? '後に内容があるか' : '前に説明があるか'}確認してください。`,
            fixKind: 'none',
          })
        }
      }
    }

    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  },
}
