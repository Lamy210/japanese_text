import { describe, expect, test } from 'vitest'
import type { Diagnostic } from '../../src/core/types'
import { collectSafeFixes } from '../../src/core/formatter/formatter'
import { sanitizeAlternatives } from '../../src/core/config/validate'
import { MAX_ALTERNATIVES_COUNT, MAX_ALTERNATIVE_LENGTH } from '../../src/core/config/schema'

const baseDiagnostic = (overrides: Partial<Diagnostic> = {}): Diagnostic => ({
  id: 'test@0-4',
  ruleId: 'test/rule',
  source: 'core',
  severity: 'warning',
  message: 'test',
  start: 0,
  end: 4,
  line: 1,
  column: 1,
  fixKind: 'suggestion',
  replacement: '修正',
  ...overrides
})

describe('Diagnostic alternatives field', () => {
  test('alternatives is optional and does not break existing diagnostics', () => {
    const d = baseDiagnostic()
    expect(d.alternatives).toBeUndefined()
    expect(d.replacement).toBe('修正')
  })

  test('alternatives can hold multiple replacement candidates', () => {
    const d = baseDiagnostic({ alternatives: ['候補A', '候補B', '候補C'] })
    expect(d.alternatives).toEqual(['候補A', '候補B', '候補C'])
  })
})

describe('collectSafeFixes never includes alternatives-bearing diagnostics as safe fixes', () => {
  test('safe fix with only replacement is collected', () => {
    const d = baseDiagnostic({ fixKind: 'safe', replacement: '安全修正' })
    const result = collectSafeFixes([d])
    expect(result).toHaveLength(1)
    expect(result[0].replacement).toBe('安全修正')
  })

  test('suggestion with alternatives is NOT collected as safe fix', () => {
    const d = baseDiagnostic({
      fixKind: 'suggestion',
      replacement: 'デフォルト',
      alternatives: ['候補1', '候補2']
    })
    const result = collectSafeFixes([d])
    expect(result).toHaveLength(0)
  })

  test('safe fix with alternatives is still collected (alternatives are additive metadata)', () => {
    // Note: In practice, rules should not set alternatives on safe fixes,
    // but the type system allows it. collectSafeFixes filters by fixKind === 'safe'
    // and replacement existence, not by alternatives absence.
    const d = baseDiagnostic({
      fixKind: 'safe',
      replacement: '安全',
      alternatives: ['別候補']
    })
    const result = collectSafeFixes([d])
    expect(result).toHaveLength(1)
    expect(result[0].replacement).toBe('安全')
  })
})

describe('sanitizeAlternatives', () => {
  test('returns undefined for empty or missing input', () => {
    expect(sanitizeAlternatives(undefined)).toBeUndefined()
    expect(sanitizeAlternatives([])).toBeUndefined()
  })

  test('filters out non-string and empty entries', () => {
    const result = sanitizeAlternatives(['valid', '', null as unknown as string, 'also-valid'])
    expect(result).toEqual(['valid', 'also-valid'])
  })

  test(`truncates to MAX_ALTERNATIVES_COUNT (${MAX_ALTERNATIVES_COUNT}) entries`, () => {
    const input = Array.from({ length: 15 }, (_, i) => `候補${i}`)
    const result = sanitizeAlternatives(input)
    expect(result).toHaveLength(MAX_ALTERNATIVES_COUNT)
  })

  test(`truncates each string to MAX_ALTERNATIVE_LENGTH (${MAX_ALTERNATIVE_LENGTH}) chars`, () => {
    const long = 'あ'.repeat(MAX_ALTERNATIVE_LENGTH + 50)
    const result = sanitizeAlternatives([long])
    expect(result![0]).toHaveLength(MAX_ALTERNATIVE_LENGTH)
  })

  test('returns undefined when all entries are invalid', () => {
    expect(sanitizeAlternatives(['', '', ''])).toBeUndefined()
  })
})
