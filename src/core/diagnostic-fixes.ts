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

/** 一括適用する Safe Fix の変更範囲 */
export interface SafeFixRange {
  readonly start: number
  readonly end: number
  readonly replacement: string
}

/**
 * Safe Fix をまとめて適用するための変更リストを組み立てる。
 *
 * 同一トランザクションに重複する範囲を渡すと CodeMirror は例外を出さず
 * 同じ修正を二重適用したり位置をマッピングして合成したりするため、
 * 位置の昇順に並べ、既に採用した範囲と重なる修正は捨てる (先に現れるものを優先)。
 * 修正なし・候補なし・範囲が不正な診断は対象外。
 */
export function planSafeFixes(
  diagnostics: readonly Pick<Diagnostic, 'start' | 'end' | 'fixKind' | 'replacement'>[]
): SafeFixRange[] {
  const candidates = diagnostics
    .filter((d) =>
      d.fixKind === 'safe' &&
      d.replacement !== undefined &&
      d.start >= 0 &&
      d.end >= d.start
    )
    .map((d) => ({ start: d.start, end: d.end, replacement: d.replacement! }))
    .sort((a, b) => a.start - b.start || a.end - b.end)

  const accepted: SafeFixRange[] = []
  for (const fix of candidates) {
    const previous = accepted[accepted.length - 1]
    if (previous !== undefined && fix.start < previous.end) continue
    accepted.push(fix)
  }
  return accepted
}
