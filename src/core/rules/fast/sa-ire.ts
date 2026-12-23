/**
 * さ入れ言葉ルール
 *
 * wording/sa-ire: 五段動詞の使役形に不要な「さ」が入った形
 * (「行かさせて」「読まさせていただく」等) を検出する。
 * 一段動詞の「食べさせて」は正しい形なので対象外とし、
 * 誤検出を避けるため対象は明示した語幹のリストに限定する。
 * 標準形への置換は提案 (suggestion) に留めて自動修正は行わない。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

/** さ入れが起きる五段動詞の未然形語幹 (あ段で終わる形) */
const STEMS = [
  '行か',
  '読ま',
  '休ま',
  '書か',
  '待た',
  '作ら',
  '使わ',
  '話さ',
  '買わ',
  '思わ',
  '言わ',
  '取ら',
  'やら',
  '歩か',
  '働か',
  '頑張ら'
] as const

/** 「させ」の後に続く活用語尾・補助動詞 (長いものを先に並べる) */
const ENDINGS =
  'ていただ|てもら|てくださ|てほし|てしま|てみ|てお|なかった|ました|ません|たい|て|る|た|ない|ます'

const SA_IRE = new RegExp(`(?:${STEMS.join('|')})させ(?:${ENDINGS})`, 'g')

export const saIreRule: CoreRule = {
  id: 'wording/sa-ire',
  category: 'wording',
  tier: 'fast',
  description:
    'さ入れ言葉 (「行かさせて」「読まさせていただく」等) を検出します。五段動詞の使役形は「行かせて」「読ませて」が標準的な形です。',
  defaultSeverity: 'info',
  run: (ctx): RawDiagnostic[] => {
    const results: RawDiagnostic[] = []
    const re = new RegExp(SA_IRE.source, SA_IRE.flags)
    let match: RegExpExecArray | null
    while ((match = re.exec(ctx.maskedText)) !== null) {
      const start = match.index
      const end = start + match[0].length
      const replacement = match[0].replace('させ', 'せ')
      results.push({
        start,
        end,
        message: `さ入れ言葉「${match[0]}」: 標準的な形は「${replacement}」です。`,
        fixKind: 'suggestion',
        replacement
      })
    }
    return results
  }
}
