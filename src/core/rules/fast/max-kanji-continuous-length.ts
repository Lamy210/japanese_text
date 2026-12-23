/**
 * 漢字の連続長ルール
 *
 * style/max-kanji-continuous-length: 漢字が上限を超えて連続する箇所を検出し、
 * 送り仮名や読点での区切りを促す。
 *
 * 安全側の設計:
 * - 行単位で数え、改行をまたいで連続とみなさない
 * - コード・URL はマスク済みテキスト上で走査するため対象外
 * - 上限は設定から変更でき (デフォルト: 6文字)、情報診断のみで自動修正はしない
 */

import type { CoreRule, RawDiagnostic, RuleContext } from '../../types'
import { KANJI } from '../shared'

/** 漢字の連なり (CJK統合漢字 + 拡張A + 互換漢字) */
const KANJI_RUN = new RegExp(`[${KANJI}]+`, 'g')

export const maxKanjiContinuousLengthRule: CoreRule = {
  id: 'style/max-kanji-continuous-length',
  category: 'style',
  tier: 'fast',
  defaultSeverity: 'info',
  description:
    '漢字が連続する長さが上限を超えていることを検出します。長い漢字の連続は読みにくいため、送り仮名や読点での区切りを検討してください。上限は設定から変更できます (デフォルト: 6文字)。自動修正はしません。',
  optionDefs: [
    { key: 'max', type: 'number', label: '漢字の連続の上限', defaultValue: 6, min: 2, max: 12 }
  ],
  run(ctx: RuleContext, setting): RawDiagnostic[] {
    const requested = setting.options?.max
    const max =
      typeof requested === 'number' && Number.isInteger(requested) && requested >= 2 && requested <= 12
        ? requested
        : 6
    const results: RawDiagnostic[] = []

    for (let i = 0; i < ctx.lines.length; i++) {
      const line = ctx.lines[i]!
      const offset = ctx.lineStarts[i]!
      const maskedLine = ctx.maskedText.slice(offset, offset + line.length)
      KANJI_RUN.lastIndex = 0
      for (let match = KANJI_RUN.exec(maskedLine); match !== null; match = KANJI_RUN.exec(maskedLine)) {
        const length = match[0].length
        if (length <= max) continue
        const start = offset + match.index
        results.push({
          start,
          end: start + length,
          message: `漢字が${length}文字連続しています (上限 ${max}文字)。送り仮名や読点で区切ると読みやすくなります。`,
          fixKind: 'none'
        })
      }
    }
    return results
  }
}
