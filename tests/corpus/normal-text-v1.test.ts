import { describe, expect, test } from 'vitest'
import { createDefaultConfig } from '../../src/core/config/validate'
import { runOwnRules } from '../../src/core/engine/engine'
import type { RuleTier } from '../../src/core/types'
import data from './normal-text-v1.json'

type NormalCase = {
  id: string
  genre: string
  group: string
  text: string
}

const cases = data.cases as NormalCase[]
const tiers: readonly RuleTier[] = ['fast', 'deep', 'idle']

function diagnosticsFor(sample: NormalCase) {
  const config = createDefaultConfig()
  return tiers.flatMap((tier) =>
    runOwnRules(sample.text, config, tier, 'markdown').diagnostics.map((diagnostic) => ({
      tier,
      ruleId: diagnostic.ruleId,
      slice: sample.text.slice(diagnostic.start, diagnostic.end),
      message: diagnostic.message
    }))
  )
}

describe('normal text corpus v1: authored false-positive regression', () => {
  test('contains enough unique authored normal samples', () => {
    expect(data.schemaVersion).toBe(1)
    expect(cases.length).toBeGreaterThanOrEqual(30)
    expect(new Set(cases.map((sample) => sample.id)).size).toBe(cases.length)
    expect(new Set(cases.map((sample) => sample.genre)).size).toBeGreaterThanOrEqual(5)
    for (const sample of cases) {
      expect(sample.id.trim()).not.toBe('')
      expect(sample.genre.trim()).not.toBe('')
      expect(sample.group).toBe('normal')
      expect(sample.text.trim()).not.toBe('')
    }
  })

  for (const sample of cases) {
    test(`${sample.id} (${sample.genre}) produces no diagnostics in the general preset`, () => {
      expect(diagnosticsFor(sample)).toEqual([])
    })
  }

  test('reports zero false alarms on this authored fixture, not real-world accuracy', () => {
    const triggered = cases.flatMap((sample) =>
      diagnosticsFor(sample).map((diagnostic) => ({ id: sample.id, ...diagnostic }))
    )
    console.info(
      'Normal-text v1 false-positive regression (authored fixture, NOT real-world accuracy):',
      JSON.stringify({ cases: cases.length, diagnostics: triggered.length })
    )
    expect(triggered).toEqual([])
  })
})
