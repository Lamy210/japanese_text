/**
 * 句読点の連続ルール
 *
 * typography/repeated-punctuation:
 * - 読点(、)・句点(。)が2文字以上連続している箇所を検出する
 *   (例: 「確認後、、対応」「完了しました。。」「完了しました、。」)。
 * - 連続に「。」が含まれる場合は「。」、読点のみなら「、」に正規化する
 *   Safe Fix を提示する。
 * - マスク済みテキストを走査するためコード・URLは対象外。
 * - 「！？」「……」は意図的な表現があるため対象外。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

/** 連続した句読点 (読点・句点のみ) */
const REPEATED = /[、。]{2,}/g

/** 連続した句読点を1つに正規化する (句点があれば句点) */
function normalizePunctuation(run: string): '。' | '、' {
  return run.includes('。') ? '。' : '、'
}

export const repeatedPunctuationRule: CoreRule = {
  id: 'typography/repeated-punctuation',
  category: 'typography',
  tier: 'fast',
  description:
    '読点(、)や句点(。)が連続している箇所を検出します。連続した句読点は1つにまとめる Safe Fix を提示します。',
  defaultSeverity: 'warning',
  run: (ctx): RawDiagnostic[] => {
    const results: RawDiagnostic[] = []
    // 共有正規表現の lastIndex を持ち越さないよう毎回複製する
    const re = new RegExp(REPEATED.source, REPEATED.flags)
    let m: RegExpExecArray | null
    while ((m = re.exec(ctx.maskedText)) !== null) {
      const run = m[0]
      const normalized = normalizePunctuation(run)
      results.push({
        start: m.index,
        end: m.index + run.length,
        message: `句読点が連続しています:「${run}」→「${normalized}」`,
        fixKind: 'safe',
        replacement: normalized
      })
    }
    return results
  }
}
