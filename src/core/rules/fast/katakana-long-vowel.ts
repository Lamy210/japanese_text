/**
 * カタカナ表記の統一ルール
 *
 * typography/katakana-long-vowel: 同じカタカナ語が長音符号 (ー) 付きと無しで
 * 文書内に混在している場合に、少数派の表記を報告する。
 *
 * 判定は形態素解析を使わない決定論的な文字列処理:
 * - カタカナの連なり (ァ-ヺ と ー) を語として抽出する
 * - 末尾の ー を除いた語幹が一致する語をグループ化する
 * - グループ内に複数の表記がある場合、多数派に合わせた置換候補を提示する
 *   (同数の場合は ー 無しを多数派とみなす。内閣告示「外来語の表記」が
 *   英語の -er/-or 語尾に長音を付けない原則を示しているため)
 * - コード・URL はマスク済みテキスト上で走査するため対象外
 *
 * 表記の統一自体は文脈依存ではないが、ローラー/ローラ のような別語を
 * 誤って同一視する可能性があるため Safe Fix ではなく Suggestion に留める。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

/** カタカナ語の連なり (ー を含む)。2文字以上のみ語として扱う */
const KATAKANA_RUN = /[ァ-ヺー]{2,}/gu

interface Occurrence {
  readonly word: string
  readonly start: number
  readonly end: number
}

/** 末尾の長音符号を1つ除いた語幹 */
function baseOf(word: string): string {
  return word.endsWith('ー') ? word.slice(0, -1) : word
}

export const katakanaLongVowelRule: CoreRule = {
  id: 'typography/katakana-long-vowel',
  category: 'typography',
  tier: 'idle',
  description:
    '同じカタカナ語の長音符号 (ー) の有無が文書内で混在している場合に、表記の統一を提案します (サーバ/サーバー など)。',
  defaultSeverity: 'info',
  run: (ctx): RawDiagnostic[] => {
    // 語幹 → 表記 → 出現位置
    const groups = new Map<string, Map<string, Occurrence[]>>()

    for (const match of ctx.maskedText.matchAll(KATAKANA_RUN)) {
      const word = match[0]
      // 行頭の ー 単体など、語として扱えないものは無視
      if (word.startsWith('ー')) continue
      const base = baseOf(word)
      if (base.length < 2) continue

      const start = match.index
      const byVariant = groups.get(base) ?? new Map<string, Occurrence[]>()
      const occurrences = byVariant.get(word) ?? []
      occurrences.push({ word, start, end: start + word.length })
      byVariant.set(word, occurrences)
      groups.set(base, byVariant)
    }

    const results: RawDiagnostic[] = []
    for (const byVariant of groups.values()) {
      if (byVariant.size < 2) continue

      // 多数派を決める。同数なら短い方 (ー 無し) を多数派とみなす
      const variants = [...byVariant.entries()].sort((a, b) => {
        const byCount = b[1].length - a[1].length
        if (byCount !== 0) return byCount
        return a[0].length - b[0].length
      })
      const majorityWord = variants[0][0]

      for (const [word, occurrences] of variants.slice(1)) {
        for (const occurrence of occurrences) {
          results.push({
            start: occurrence.start,
            end: occurrence.end,
            message: `表記の混在: 「${word}」と「${majorityWord}」が使われています。文書内で表記を統一してください。`,
            fixKind: 'suggestion',
            replacement: majorityWord
          })
        }
      }
    }

    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
