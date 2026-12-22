/**
 * 診断の修正候補列挙
 *
 * 規約: `replacement` が第一候補、`alternatives` は第一候補を除く追加候補。
 * ピッカーUIなど全候補を列挙する場所では、必ずこの関数を経由して
 * 第一候補の取りこぼし (または重複表示) を防ぐ。
 */

import type { Diagnostic } from './types'

/** 修正候補を第一候補から順に重複なく返す。候補がなければ空配列 */
export function fixCandidates(
  diagnostic: Pick<Diagnostic, 'replacement' | 'alternatives'>
): string[] {
  const candidates: string[] = []
  const push = (value: string | undefined): void => {
    if (value !== undefined && !candidates.includes(value)) candidates.push(value)
  }
  push(diagnostic.replacement)
  for (const alternative of diagnostic.alternatives ?? []) push(alternative)
  return candidates
}
