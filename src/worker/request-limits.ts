import type { RuleTier } from '../core/types'
import type { LintRequest } from './protocol'

/** Hard upper bound for a single analysis request, applied on both main thread and Worker. */
export const MAX_ANALYSIS_TEXT_LENGTH = 1_000_000
export const MAX_ANALYSIS_TIERS = 3

export function isLintTier(value: unknown): value is RuleTier {
  return value === 'fast' || value === 'deep' || value === 'idle'
}

/** Returns unique valid tiers, or null for empty/duplicate/unknown tiers. */
export function normalizeLintTiers(value: unknown): RuleTier[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ANALYSIS_TIERS) return null
  const tiers: RuleTier[] = []
  for (const item of value) {
    if (!isLintTier(item) || tiers.includes(item)) return null
    tiers.push(item)
  }
  return tiers
}

/** Tiers that should receive a terminal error even when the request itself is malformed. */
export function errorResponseTiers(value: unknown): RuleTier[] {
  if (Array.isArray(value)) {
    const unique = [...new Set(value.filter(isLintTier))]
    if (unique.length > 0) return unique
  }
  return ['fast']
}

export function analysisTextLimitMessage(length: number): string {
  return `文書が解析上限 (${MAX_ANALYSIS_TEXT_LENGTH.toLocaleString('ja-JP')}文字) を超えています（${length.toLocaleString('ja-JP')}文字）。文書を分割してください。`
}

export function lintRequestInputError(request: Pick<LintRequest, 'text'>): string | null {
  if (typeof request.text !== 'string') return '解析リクエストの本文が不正です。'
  if (request.text.length > MAX_ANALYSIS_TEXT_LENGTH) return analysisTextLimitMessage(request.text.length)
  return null
}
