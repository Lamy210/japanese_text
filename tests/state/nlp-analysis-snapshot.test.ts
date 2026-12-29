import { describe, expect, test } from 'vitest'
import {
  canReuseAnalysisSnapshot,
  createAnalysisSnapshot
} from '../../src/core/nlp/analysis-snapshot'
import type { MorphToken } from '../../src/core/nlp/types'

describe('AnalysisSnapshot reuse key', () => {
  const tokens: readonly MorphToken[] = []
  const snapshot = createAnalysisSnapshot(7, 'markdown', 120, tokens)

  test('keeps the exact token array so every provider shares one result', () => {
    expect(snapshot.tokens).toBe(tokens)
    expect(snapshot.revision).toBe(7)
    expect(snapshot.sourceUtf16Length).toBe(120)
  })

  test('reuses only when revision, document type and input length all match', () => {
    expect(canReuseAnalysisSnapshot(snapshot, 7, 'markdown', 120)).toBe(true)
    expect(canReuseAnalysisSnapshot(snapshot, 8, 'markdown', 120)).toBe(false)
    expect(canReuseAnalysisSnapshot(snapshot, 6, 'markdown', 120)).toBe(false)
    expect(canReuseAnalysisSnapshot(snapshot, 7, 'text', 120)).toBe(false)
    expect(canReuseAnalysisSnapshot(snapshot, 7, 'markdown', 121)).toBe(false)
  })

  test('never reuses a missing snapshot', () => {
    expect(canReuseAnalysisSnapshot(null, 7, 'markdown', 120)).toBe(false)
  })
})
