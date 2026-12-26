import { describe, expect, test } from 'vitest'
import { findAdjacentDiagnostic } from '../../src/core/diagnostic-navigation'

type Item = { id: string; start: number; end: number }

const items: Item[] = [
  { id: 'a', start: 2, end: 4 },
  { id: 'b', start: 10, end: 12 },
  { id: 'c', start: 20, end: 25 }
]

describe('findAdjacentDiagnostic', () => {
  test('returns undefined when there are no diagnostics', () => {
    expect(findAdjacentDiagnostic([], null, 0, 'next')).toBeUndefined()
    expect(findAdjacentDiagnostic([], 'x', 0, 'prev')).toBeUndefined()
  })

  test('moves next and prev from the selected diagnostic and wraps', () => {
    expect(findAdjacentDiagnostic(items, 'a', 0, 'next')?.id).toBe('b')
    expect(findAdjacentDiagnostic(items, 'b', 0, 'prev')?.id).toBe('a')
    expect(findAdjacentDiagnostic(items, 'c', 0, 'next')?.id).toBe('a')
    expect(findAdjacentDiagnostic(items, 'a', 0, 'prev')?.id).toBe('c')
  })

  test('without selection finds the next diagnostic at or after the cursor', () => {
    expect(findAdjacentDiagnostic(items, null, 0, 'next')?.id).toBe('a')
    expect(findAdjacentDiagnostic(items, null, 4, 'next')?.id).toBe('b')
    expect(findAdjacentDiagnostic(items, null, 12, 'next')?.id).toBe('c')
  })

  test('without selection wraps forward at the end', () => {
    expect(findAdjacentDiagnostic(items, null, 25, 'next')?.id).toBe('a')
    expect(findAdjacentDiagnostic(items, null, 100, 'next')?.id).toBe('a')
  })

  test('without selection finds the previous diagnostic ending at or before the cursor', () => {
    expect(findAdjacentDiagnostic(items, null, 25, 'prev')?.id).toBe('c')
    expect(findAdjacentDiagnostic(items, null, 12, 'prev')?.id).toBe('b')
    expect(findAdjacentDiagnostic(items, null, 4, 'prev')?.id).toBe('a')
  })

  test('without selection wraps backward at the start', () => {
    expect(findAdjacentDiagnostic(items, null, 0, 'prev')?.id).toBe('c')
    expect(findAdjacentDiagnostic(items, null, 1, 'prev')?.id).toBe('c')
  })

  test('falls back to cursor lookup when the selected id is stale', () => {
    expect(findAdjacentDiagnostic(items, 'old-id', 10, 'next')?.id).toBe('b')
    expect(findAdjacentDiagnostic(items, 'old-id', 10, 'prev')?.id).toBe('a')
  })
})
