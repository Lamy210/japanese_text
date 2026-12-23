/**
 * 助詞の重複 Provider
 *
 * Lindera形態素解析結果から、同一文内で同じ助詞が隣接している箇所を検出する。
 * 形態素が分かることで「母は」「これは花」のような語の一部+助詞は隣接助詞に
 * ならないため、文字列の単純比較より誤検出が少ない。
 *
 * 安全側の設計:
 * - 係助詞 (は・も等) と終助詞 (ね・よ等) は、対比・強調・話し言葉で
 *   正当に連続しうるため対象外
 * - 引用・例示 (括弧や鉤括弧の内側) は対象外
 * - fixKind は必ず 'none' (不要な助詞かどうかは文脈依存で自動修正できない)
 */

import type { MorphToken } from './types'
import type { RawDiagnostic } from '../types'

export const PARTICLE_REPETITION_RULE_ID = 'wording/particle-repetition-morph'

export interface ParticleRepetitionDiagnostic extends RawDiagnostic {
  readonly id: string
}

const OPENERS: ReadonlySet<string> = new Set(['（', '(', '「', '『', '【', '〔', '〈', '《', '［', '['])
const CLOSERS: ReadonlySet<string> = new Set(['）', ')', '」', '』', '】', '〕', '〉', '》', '］', ']'])

/** 連続しても不自然とは限らない助詞の品詞詳細 */
const EXCLUDED_POS_DETAILS: readonly string[] = ['係助詞', '終助詞']

function isExcluded(token: MorphToken): boolean {
  return token.posDetails.some((detail) => EXCLUDED_POS_DETAILS.includes(detail))
}

/** 括弧の深さを各indexについて計算する */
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
  return `${PARTICLE_REPETITION_RULE_ID}@${start}-${end}-${index}`
}

/**
 * 文ごとに、同じ助詞が隣接している箇所を返す。
 * 3連続 ("ををを") は2箇所 (2個目・3個目) として報告する。
 */
export function findParticleRepetitionCandidates(
  tokens: readonly MorphToken[]
): ParticleRepetitionDiagnostic[] {
  const results: ParticleRepetitionDiagnostic[] = []

  // sentenceId 単位でまとめる (トークン順は保持する)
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
    for (let i = 1; i < sentence.length; i++) {
      const previous = sentence[i - 1]!
      const token = sentence[i]!
      if (previous.pos !== 'particle' || token.pos !== 'particle') continue
      if (previous.surface !== token.surface) continue
      if (depths[i] !== 0) continue
      if (isExcluded(previous) || isExcluded(token)) continue
      results.push({
        id: makeDiagnosticId(token.startUtf16, token.endUtf16, results.length),
        start: token.startUtf16,
        end: token.endUtf16,
        message: `助詞「${token.surface}」が連続しています。不要な助詞や入力の重複がないか確認してください。`,
        fixKind: 'none'
      })
    }
  }

  return results
}
