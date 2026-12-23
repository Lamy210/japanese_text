/**
 * style/clause-comma — 節の直後に読点がない箇所へ追加を提案する。
 *
 * 条件・理由・逆接などの節の終わりを示す明確なマーカー (場合・たら・れば・なら・
 * ので・のに・けれど 等) の直後が漢字またはカタカナで始まる場合だけを対象にする。
 * 「場合によっては」「場合の処理」「ならびに」のように助詞やひらがなが続く形は
 * 節の境界ではないことが多いため除外する。
 *
 * 読点の位置は意味の解釈に影響しうるため Safe Fix にはせず Suggestion に留める。
 * コード・URL はマスク済みテキスト上で走査し、括弧・引用の内部と見出し行は対象外。
 */
import type { CoreRule, RawDiagnostic } from '../../types'
import { isHeadingLine, KANJI } from '../shared'

/** 節の終わりを示すマーカー（長いものを先に置く） */
const MARKERS = /けれども|けれど|けども|けど|ものの|ならば|のに|ので|たら|(?<=[けげせてねべめれ])ば|なら|場合/g

/** マーカーの直後が「新しい語の開始」に見えるか（漢字・カタカナ） */
const NEXT_WORD = new RegExp(`[${KANJI}々〆ヵヶァ-ヺ]`)

const OPENERS = new Set(['（', '(', '「', '『', '【', '〔', '〈', '《', '［', '['])
const CLOSERS = new Set(['）', ')', '」', '』', '】', '〕', '〉', '》', '］', ']'])

/**
 * 各位置の括弧・引用の深さを返す。
 * 深さ > 0 の位置は引用・補足の内部なので提案しない。
 */
function bracketDepths(text: string): number[] {
  const depths = new Array<number>(text.length).fill(0)
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (OPENERS.has(ch)) {
      depths[i] = depth
      depth++
    } else if (CLOSERS.has(ch)) {
      depth = Math.max(0, depth - 1)
      depths[i] = depth
    } else {
      depths[i] = depth
    }
  }
  return depths
}

export const clauseCommaRule: CoreRule = {
  id: 'style/clause-comma',
  category: 'style',
  tier: 'fast',
  description: '条件や理由などの節の直後に読点がない箇所を検出し、区切りの追加を提案します（形態素解析なし・自動修正なし）。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const text = ctx.maskedText
    const depths = bracketDepths(text)
    const diagnostics: RawDiagnostic[] = []
    MARKERS.lastIndex = 0
    for (let match = MARKERS.exec(text); match !== null; match = MARKERS.exec(text)) {
      const marker = match[0]
      const start = match.index
      const end = start + marker.length
      // 引用・括弧の内部は対象外
      if (depths[start] !== 0) continue
      // 直後に2文字以上あり、漢字・カタカナで新しい語が始まる場合だけ提案する
      if (end + 1 >= text.length) continue
      if (!NEXT_WORD.test(text[end])) continue
      // 「場合分け」のような複合語は節の境界ではない
      if (marker === '場合' && text.startsWith('分け', end)) continue
      // 見出し行は対象外
      const lineStart = text.lastIndexOf('\n', start - 1) + 1
      const lineEnd = text.indexOf('\n', start)
      const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd)
      if (isHeadingLine(line)) continue

      diagnostics.push({
        start,
        end,
        message: `「${marker}」の後に読点(、)を入れると区切りが明確になります。`,
        fixKind: 'suggestion',
        replacement: `${marker}、`,
      })
    }
    return diagnostics
  },
}
