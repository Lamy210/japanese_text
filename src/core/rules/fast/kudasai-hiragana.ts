/**
 * 補助動詞「ください」の表記チェック。
 *
 * 「〜て下さい」「〜ないで下さい」の「下さい」は補助動詞なので、公用文の
 * 表記ではひらがなで「ください」と書く。一方「水を下さい」のように物を
 * 請う本文動詞は漢字が正しいため、て形・ないで形の直後だけを対象にする。
 *
 * Reference: 文化庁「公用文作成の考え方」 (漢字とひらがなの使い分け)
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const PATTERN = /(?:て|ないで)下さい/g

export const kudasaiHiraganaRule: CoreRule = {
  id: 'wording/kudasai-hiragana',
  category: 'wording',
  tier: 'fast',
  defaultSeverity: 'info',
  description:
    '「〜て下さい」の「下さい」は補助動詞なので、ひらがなの「〜てください」と書きます。物を請う「水を下さい」は漢字が正しい形です。',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (const match of ctx.maskedText.matchAll(PATTERN)) {
      const replacement = match[0].replace('下さい', 'ください')
      results.push({
        start: match.index,
        end: match.index + match[0].length,
        message: `補助動詞はひらがなで書きます:「${match[0]}」→「${replacement}」`,
        fixKind: 'safe',
        replacement
      })
    }
    return results
  }
}
