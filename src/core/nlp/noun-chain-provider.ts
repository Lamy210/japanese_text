/**
 * 名詞の連鎖 Provider
 *
 * Lindera 形態素解析結果から、1 文の中で名詞が 3 語以上つながっている
 * 箇所を検出する。「データ取得方法変更手順」のように名詞が連続すると
 * どこで区切るか読み手が判断しづらい。
 *
 * 安全側の設計:
 * - 固有名詞・数・代名詞・非自立名詞・接尾辞は連鎖に含めない
 *   （製品名や「〜件」などの定型表現を誤検出しないため）
 * - 括弧の内側は対象外
 * - fixKind は 'none'（助詞を足すか文を分けるかは文脈依存）
 */

import type { MorphToken } from './types'
import type { RawDiagnostic } from '../types'

export const NOUN_CHAIN_RULE_ID = 'style/noun-chain-morph'

export interface NounChainDiagnostic extends RawDiagnostic {
  readonly id: string
}

/** 連鎖とみなす最小の名詞数 */
const MIN_TOKENS = 3
/** 連鎖とみなす最小の文字数（短い複合語を避ける） */
const MIN_LENGTH = 6

const OPENERS: ReadonlySet<string> = new Set(['（', '(', '「', '『', '【', '〔', '〈', '《', '［', '['])
const CLOSERS: ReadonlySet<string> = new Set(['）', ')', '」', '』', '】', '〕', '〉', '》', '］', ']'])

/** 連鎖に含めない品詞詳細 */
const EXCLUDED_POS_DETAILS: readonly string[] = ['固有名詞', '数', '代名詞', '非自立', '接尾']

function isChainableNoun(token: MorphToken): boolean {
  if (token.pos !== 'noun') return false
  if (token.isUnknown === true) return false
  return !token.posDetails.some((detail) => EXCLUDED_POS_DETAILS.includes(detail))
}

function bracketDepths(tokens: readonly MorphToken[]): number[] {
  const depths: number[] = []
  let depth = 0
  for (const token of tokens) {
    depths.push(depth)
    if (OPENERS.has(token.surface)) depth++
    else if (CLOSERS.has(token.surface)) depth = Math.max(0, depth - 1)
  }
  return depths
}

function makeDiagnosticId(start: number, end: number, index: number): string {
  return `${NOUN_CHAIN_RULE_ID}@${start}-${end}-${index}`
}

export function findNounChainCandidates(tokens: readonly MorphToken[]): NounChainDiagnostic[] {
  const results: NounChainDiagnostic[] = []

  const sentences: MorphToken[][] = []
  for (const token of tokens) {
    const current = sentences[sentences.length - 1]
    if (current !== undefined && current[0]!.sentenceId === token.sentenceId) {
      current.push(token)
    } else {
      sentences.push([token])
    }
  }

  for (const sentence of sentences) {
    const depths = bracketDepths(sentence)
    let i = 0
    while (i < sentence.length) {
      const token = sentence[i]!
      if (!isChainableNoun(token) || depths[i] !== 0) {
        i++
        continue
      }
      let end = i
      while (
        end + 1 < sentence.length &&
        isChainableNoun(sentence[end + 1]!) &&
        depths[end + 1] === 0
      ) {
        end++
      }
      const count = end - i + 1
      if (count >= MIN_TOKENS) {
        const first = sentence[i]!
        const last = sentence[end]!
        const length = last.endUtf16 - first.startUtf16
        if (length >= MIN_LENGTH) {
          const chain = sentence.slice(i, end + 1).map((t) => t.surface).join('')
          results.push({
            id: makeDiagnosticId(first.startUtf16, last.endUtf16, results.length),
            start: first.startUtf16,
            end: last.endUtf16,
            message: `名詞が${count}語連続しています:「${chain}」。助詞「の」などを入れるか、文を分けると読みやすくなります。`,
            fixKind: 'none'
          })
        }
      }
      i = end + 1
    }
  }

  return results
}
