/**
 * 「の」の連鎖ルール
 *
 * style/particle-no-chain: 句読点などで区切られた1つのまとまりの中に
 * 「の」が繰り返し現れる場合に、文の分割や言い換えを促す。
 *
 * 安全側の設計:
 * - 形態素解析は使わず、「の」の出現回数だけで判定する
 * - 「この」「その」「あの」「どの」の「の」は名詞の連鎖ではないため数えない
 * - 閾値 (既定は1つのまとまりにつき3回まで) を超えた場合だけ指摘する
 * - コード・URL はマスク済みテキスト上で判定する
 * - 情報診断のみで自動修正はしない
 */

import type { CoreRule, RawDiagnostic, RuleContext } from '../../types'

/** まとまりを区切る文字 (句読点・括弧・改行・表の区切り) */
const CLAUSE_DELIMITERS = new Set([
  '、', '。', '，', '．', ',', '.', '！', '？', '!', '?', ';', '；', ':', '：',
  '\n', '\r', '|', '「', '」', '『', '』', '（', '）', '(', ')', '【', '】'
])

const NO_PARTICLE = 'の'

/** 直前に来ても連鎖として数えない「の」(この/その/あの/どの) */
const DEMONSTRATIVE_STEMS = new Set(['こ', 'そ', 'あ', 'ど'])

export const particleNoChainRule: CoreRule = {
  id: 'style/particle-no-chain',
  category: 'style',
  tier: 'fast',
  defaultSeverity: 'info',
  description:
    '1つのまとまりの中に「の」が繰り返し現れる場合に、文の分割や言い換えを提案します。形態素解析は行わず、出現回数だけで判定します。自動修正はしません。',
  optionDefs: [
    { key: 'max', type: 'number', label: '1つのまとまりで許容する「の」の回数', defaultValue: 3, min: 2, max: 6 }
  ],
  run(ctx: RuleContext, setting): RawDiagnostic[] {
    const requested = setting.options?.max
    const max =
      typeof requested === 'number' && Number.isInteger(requested) && requested >= 2 && requested <= 6
        ? requested
        : 3
    const results: RawDiagnostic[] = []
    const masked = ctx.maskedText

    let first: number | null = null
    let last = -1
    let count = 0

    const flush = (): void => {
      if (count > max && first !== null) {
        results.push({
          start: first,
          end: last + 1,
          message: `1つのまとまりの中に「の」が${count}回現れています。文を分けるか、別の助詞や表現に言い換えてください。`,
          fixKind: 'none'
        })
      }
      first = null
      last = -1
      count = 0
    }

    for (let i = 0; i < masked.length; i++) {
      const ch = masked[i]!
      if (ch === '\uFFFF') continue
      if (CLAUSE_DELIMITERS.has(ch)) {
        flush()
      } else if (ch === NO_PARTICLE) {
        const prev = i > 0 ? masked[i - 1] : undefined
        if (prev !== undefined && DEMONSTRATIVE_STEMS.has(prev)) continue
        if (first === null) first = i
        last = i
        count++
      }
    }
    flush()
    return results
  }
}
