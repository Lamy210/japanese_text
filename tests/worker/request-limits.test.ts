import { describe, expect, test } from 'vitest'
import {
  MAX_ANALYSIS_TEXT_LENGTH,
  analysisTextLimitMessage,
  errorResponseTiers,
  isLintTier,
  lintRequestInputError,
  normalizeLintTiers
} from '../../src/worker/request-limits'

describe('request-limits', () => {
  test('isLintTier accepts only valid rule tiers', () => {
    expect(isLintTier('fast')).toBe(true)
    expect(isLintTier('deep')).toBe(true)
    expect(isLintTier('idle')).toBe(true)
    expect(isLintTier('unknown')).toBe(false)
    expect(isLintTier(null)).toBe(false)
  })

  test('normalizeLintTiers rejects empty, duplicate, over-limit, or unknown tiers', () => {
    expect(normalizeLintTiers(['fast'])).toEqual(['fast'])
    expect(normalizeLintTiers(['fast', 'deep', 'idle'])).toEqual(['fast', 'deep', 'idle'])
    expect(normalizeLintTiers([])).toBeNull()
    expect(normalizeLintTiers(['fast', 'fast'])).toBeNull()
    expect(normalizeLintTiers(['fast', 'deep', 'idle', 'fast'])).toBeNull()
    expect(normalizeLintTiers(['unknown'])).toBeNull()
    expect(normalizeLintTiers(null)).toBeNull()
  })

  test('errorResponseTiers extracts unique valid tiers or falls back to fast', () => {
    expect(errorResponseTiers(['fast', 'deep'])).toEqual(['fast', 'deep'])
    expect(errorResponseTiers(['fast', 'fast'])).toEqual(['fast'])
    expect(errorResponseTiers(['unknown'])).toEqual(['fast'])
    expect(errorResponseTiers(null)).toEqual(['fast'])
  })

  test('lintRequestInputError rejects oversize or non-string text', () => {
    expect(lintRequestInputError({ text: 'ok' })).toBeNull()
    const oversize = 'a'.repeat(MAX_ANALYSIS_TEXT_LENGTH + 1)
    expect(lintRequestInputError({ text: oversize })).toBe(analysisTextLimitMessage(oversize.length))
    expect(lintRequestInputError({ text: null as unknown as string })).toBe('解析リクエストの本文が不正です。')
  })
})
