/**
 * 入れ子になった条件節の検出ルール。
 *
 * 一文に条件・理由・逆接などの節マーカーが多く含まれる場合、
 * 読み手は係り先を追いながら読む必要があり理解負荷が高い。
 * 形態素解析なしの決定的ヒューリスティックとして、マーカーの出現数を数える。
 * 意味的な入れ子の深さまでは判定できないため info のみ・自動修正なし。
 */
import type { CoreRule, RawDiagnostic } from '../../types'
import { splitSentences } from '../../text/segmenter'

/**
 * 節マーカー。長い形を先に置き、1回の出現で1カウントにする
 * （「ならば」が「なら」+「ば」に分解されないように）。
 */
const CLAUSE_MARKER =
  /ならば|ければ|けれども|けれど|けども|けど|ものの|ながら|つつ|のに|ので|ため|たら|ても|でも|場合|(?<=[けげせてねべめれ])ば|(?:した|する|され|でき|なり|あり|い|く|る|っ|た|て|な|だ|で)(?:とき|時)|なら/g

/** これを超えたら「入れ子が多い」とみなす節マーカー数 */
const MAX_CLAUSES = 3

export const nestedClauseRule: CoreRule = {
  id: 'style/nested-clause',
  category: 'style',
  tier: 'fast',
  description: '条件・理由・逆接の節が一文に多く重なっている箇所を検出します（形態素解析なし）',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (const span of splitSentences(ctx.maskedText)) {
      const sentence = ctx.maskedText.slice(span.start, span.end)
      const markers = sentence.match(CLAUSE_MARKER)
      if (markers === null || markers.length < MAX_CLAUSES) continue
      results.push({
        start: span.start,
        end: span.end,
        message: `条件や節が${markers.length}個重なっています。文を分けると読みやすくなります。`,
        fixKind: 'none',
      })
    }
    return results
  },
}
