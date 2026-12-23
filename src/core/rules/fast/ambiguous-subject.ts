/**
 * 主語が曖昧な文の検出ルール。
 *
 * 「太郎が花子が好き」のように「が」で示された名詞が2つ続き、
 * 心理述語（好き・嫌い等）が係る場合、どちらが主語か読み手に伝わらない。
 * 形態素解析なしの決定的ヒューリスティックとして、この明確な型だけを検出する。
 * 主語の候補が一意に決められないため info のみ・自動修正なし。
 */
import type { CoreRule, RawDiagnostic } from '../../types'
import { splitSentences } from '../../text/segmenter'

/**
 * 二重主語 + 心理述語。
 * 「が」2つの直後に述語が続く場合だけを対象にし、
 * 「好きな人」のような連体修飾は (?!な|の) で除外する。
 */
const DOUBLE_SUBJECT =
  /([^、。が\s]{1,12})が([^、。\s]{1,12})が(?:好き|嫌い|ほしい|欲しい|苦手|得意|怖い|嬉しい|悲しい)(?![なの])/g

export const ambiguousSubjectRule: CoreRule = {
  id: 'style/ambiguous-subject',
  category: 'style',
  tier: 'fast',
  description: '「が」が2つ続く心理述語の文で、主語が曖昧な箇所を検出します（形態素解析なし）',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (const span of splitSentences(ctx.maskedText)) {
      const sentence = ctx.maskedText.slice(span.start, span.end)
      const pattern = new RegExp(DOUBLE_SUBJECT.source, 'g')
      let match: RegExpExecArray | null
      while ((match = pattern.exec(sentence)) !== null) {
        results.push({
          start: span.start + match.index,
          end: span.start + match.index + match[0].length,
          message: `「${match[0]}」は主語が2つあり、どちらが主語か曖昧です。「太郎は花子が好きです」のように主題を「は」で示すか、文を分けてください。`,
          fixKind: 'none',
        })
      }
    }
    return results
  },
}
