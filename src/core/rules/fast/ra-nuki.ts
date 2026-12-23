/**
 * ら抜き言葉ルール
 *
 * wording/ra-nuki: 一段動詞の可能形から「ら」が抜けた形
 * (「見れる」「食べれる」等) を検出する。
 * 口語では広く使われるため情報診断とし、標準形への置換は
 * 提案 (suggestion) に留めて自動修正は行わない。
 * 誤検出を避けるため、対象は明示した語幹のリストに限定する
 * (「切れる」「忘れる」のように「れる」で終わる正しい動詞があるため)。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

/** ら抜きが起きる一段動詞の語幹 (「れる」で終わる別の動詞と衝突しないもの) */
const STEMS = [
  '見',
  '食べ',
  '寝',
  '起き',
  '来',
  '出',
  '着',
  '覚え',
  '考え',
  '教え',
  '止め',
  '決め',
  '調べ',
  '始め'
] as const

/** 語幹の後に続く活用語尾 (長いものを先に並べる) */
const ENDINGS = 'ませんでした|ません|ました|ます|なかった|ない|れば|そう|ず|て|た|る'

const RA_NUKI = new RegExp(`(?:${STEMS.join('|')})れ(?:${ENDINGS})`, 'g')

export const raNukiRule: CoreRule = {
  id: 'wording/ra-nuki',
  category: 'wording',
  tier: 'fast',
  description:
    'ら抜き言葉 (「見れる」「食べれる」等) を検出します。口語では一般的ですが、書き言葉では「見られる」「食べられる」が標準的な形です。',
  defaultSeverity: 'info',
  run: (ctx): RawDiagnostic[] => {
    const results: RawDiagnostic[] = []
    const re = new RegExp(RA_NUKI.source, RA_NUKI.flags)
    let match: RegExpExecArray | null
    while ((match = re.exec(ctx.maskedText)) !== null) {
      const start = match.index
      const end = start + match[0].length
      // 最初の「れ」がら抜きの「れ」。語尾「れば」の「れ」は後ろにあるため影響しない
      const replacement = match[0].replace('れ', 'られ')
      results.push({
        start,
        end,
        message: `ら抜き言葉「${match[0]}」: 書き言葉では「${replacement}」が標準的な形です。`,
        fixKind: 'suggestion',
        replacement
      })
    }
    return results
  }
}
