import { describe, expect, test } from 'vitest'
import data from './rewrite-candidates-v1.json'
import { evaluateRewriteCandidates, type RewriteCandidateCase } from './rewrite-quality'

const cases = data.cases as RewriteCandidateCase[]

describe('rewrite candidate corpus v1: authored safety regression', () => {
  test('contains unique, well-formed candidate cases across all statuses', () => {
    expect(data.schemaVersion).toBe(1)
    expect(cases.length).toBeGreaterThanOrEqual(15)
    expect(new Set(cases.map((sample) => sample.id)).size).toBe(cases.length)
    expect(new Set(cases.map((sample) => sample.expectedStatus))).toEqual(new Set(['pass', 'warn', 'reject']))
    for (const sample of cases) {
      expect(sample.id.trim()).not.toBe('')
      expect(sample.ruleId.trim()).not.toBe('')
      expect(sample.original.trim()).not.toBe('')
      expect(sample.candidate === '' || sample.candidate.trim() !== '').toBe(true)
      expect(Array.isArray(sample.expectedReasonIncludes ?? [])).toBe(true)
      if (sample.semantic?.throws) {
        expect(sample.expectedStatus).not.toBe('reject')
      }
    }
  })

  for (const sample of cases) {
    test(`${sample.id}: ${sample.expectedStatus}`, () => {
      expect(evaluateRewriteCandidates([sample]).mismatches).toEqual([])
    })
  }

  test('reports the full status distribution and no mismatches', () => {
    const summary = evaluateRewriteCandidates(cases)
    expect(summary.cases).toBe(cases.length)
    expect(summary.statusCounts).toEqual({ pass: 5, warn: 5, reject: 7 })
    expect(summary.mismatches).toEqual([])
  })

  test('returns mismatch details instead of hiding a regression', () => {
    const broken = structuredClone(cases.find((sample) => sample.id === 'reject-missing-number-and-unit')!)
    broken.expectedStatus = 'pass'
    broken.expectedReasonIncludes = ['存在しない理由']
    broken.expectedCheckStatuses = { 'logic:negation': 'reject' }
    const summary = evaluateRewriteCandidates([broken])
    expect(summary.mismatches).toHaveLength(1)
    const mismatch = summary.mismatches[0]!
    expect(mismatch.expectedStatus).toBe('pass')
    expect(mismatch.actualStatus).toBe('reject')
    expect(mismatch.missingReasons).toEqual(['存在しない理由'])
    expect(mismatch.checkMismatches.length).toBeGreaterThan(0)
  })
})
