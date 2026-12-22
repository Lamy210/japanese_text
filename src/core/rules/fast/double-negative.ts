/**
 * 二重否定ルール
 *
 * wording/double-negative: 否定が重なった読みにくい表現を検出する。
 * 二重否定は一概に誤りではなく、婉曲・強調・引用として意図されることも
 * あるため情報診断のみとし、自動修正は行わない。
 * 「ざるを得ない」「なければならない」等の定型表現は対象外。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

interface DoubleNegativeEntry {
  pattern: RegExp
  note: string
}

const ENTRIES: readonly DoubleNegativeEntry[] = [
  {
    pattern: /ない(?:こと|事)は(?:ない|無い|ありません)/g,
    note: '肯定の意味ですが二重否定で意図が読み取りにくいため、肯定の表現を検討してください。'
  },
  {
    pattern: /ない(?:わけ|訳)(?:では|でも)(?:ない|無い|ありません)/g,
    note: '部分肯定で何が成り立つか曖昧になりがちです。肯定の範囲を明示してください。'
  },
  {
    pattern: /ないもの(?:では|でも)(?:ない|無い|ありません)/g,
    note: '二重否定です。肯定の表現に整理できないか検討してください。'
  },
  {
    pattern: /ないとは(?:言い切れ|いい切れ|言え|いえ)(?:ない|ません)/g,
    note: '断定を避ける二重否定です。言えることと確度を明示してください。'
  },
  {
    pattern: /ないとは限らない/g,
    note: '「起こり得る」の意味ですが二重否定で読みにくいため、可能性の表現を検討してください。'
  },
  {
    pattern: /ないでも(?:ない|無い|ありません)/g,
    note: '二重否定です。肯定の表現を検討してください。'
  }
]

export const doubleNegativeRule: CoreRule = {
  id: 'wording/double-negative',
  category: 'wording',
  tier: 'fast',
  description:
    '二重否定 (「〜ないことはない」「〜ないわけではない」等) を検出します。意味が取りにくい表現ですが、婉曲や強調の意図的な用法もあるため情報診断とし、自動修正は行いません。',
  defaultSeverity: 'info',
  run: (ctx): RawDiagnostic[] => {
    const results: RawDiagnostic[] = []
    // 同一spanの重複を避ける (複数エントリの正規表現が重なる場合への備え)
    const seenSpans = new Set<string>()
    for (const entry of ENTRIES) {
      const re = new RegExp(entry.pattern.source, entry.pattern.flags)
      let match: RegExpExecArray | null
      while ((match = re.exec(ctx.maskedText)) !== null) {
        const start = match.index
        const end = start + match[0].length
        const span = `${start}:${end}`
        if (seenSpans.has(span)) continue
        seenSpans.add(span)
        results.push({
          start,
          end,
          message: `二重否定「${match[0]}」: ${entry.note}`,
          fixKind: 'none'
        })
      }
    }
    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
