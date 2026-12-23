/**
 * style/non-joyo-kanji — 常用漢字表にない漢字を検出する。
 *
 * 常用漢字外の漢字は、公用文や読み手のリテラシーを問わない文章では
 * 仮名書きや言い換えが推奨されることがある。ただし人名・地名・専門用語
 * では正当に使われるため、情報診断のみとし自動修正はしない。
 *
 * 同じ漢字は最初の出現位置に1件だけまとめて報告する (文書全体で
 * 大量の指摘にならないようにするため)。マスク済みテキストを見るので
 * コード・URL は対象外。
 */

import type { CoreRule, RuleContext, RawDiagnostic } from '../../types'
import { KANJI } from '../shared'
import { isJoyoKanji } from '../../dictionary/joyo-kanji'

const KANJI_CHAR = new RegExp(`[${KANJI}]`, 'gu')

/** 漢字1文字ごとの出現情報 */
interface Occurrence {
  first: number
  count: number
}

export const nonJoyoKanjiRule: CoreRule = {
  id: 'style/non-joyo-kanji',
  category: 'style',
  tier: 'fast',
  description: '常用漢字表にない漢字を検出し、仮名書きや言い換えの検討を促します (情報診断・自動修正なし)。',
  defaultSeverity: 'info',
  run(ctx: RuleContext): RawDiagnostic[] {
    const occurrences = new Map<string, Occurrence>()
    KANJI_CHAR.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = KANJI_CHAR.exec(ctx.maskedText)) !== null) {
      const char = match[0]
      if (isJoyoKanji(char)) continue
      const existing = occurrences.get(char)
      if (existing === undefined) {
        occurrences.set(char, { first: match.index, count: 1 })
      } else {
        existing.count++
      }
    }

    const results: RawDiagnostic[] = []
    for (const [char, occurrence] of occurrences) {
      const countNote = occurrence.count > 1 ? `（文書内 ${occurrence.count} 回）` : ''
      results.push({
        start: occurrence.first,
        end: occurrence.first + char.length,
        message: `「${char}」は常用漢字表にない漢字です${countNote}。仮名書きや言い換えを検討してください。`,
        fixKind: 'none',
      })
    }

    return results.sort((a, b) => a.start - b.start)
  },
}
