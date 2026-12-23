import { afterEach, describe, expect, test } from 'vitest'
import type { Diagnostic } from '../../src/core/types'
import { appState } from '../../src/state/app-state'

function diagnostic(
  id: string,
  ruleId: string,
  severity: Diagnostic['severity'] = 'info'
): Diagnostic {
  return {
    id,
    ruleId,
    severity,
    message: 'テスト診断',
    start: 0,
    end: 2,
    line: 1,
    column: 1,
    fixKind: 'none',
    source: 'core'
  }
}

describe('smell filter narrows the diagnostics', () => {
  afterEach(() => {
    appState.setSmellFilter(null)
    appState.setSeverityFilter('all')
    appState.resetDiagnosticsForDocumentContext()
  })

  test('keeps only diagnostics mapped to the selected smell', () => {
    appState.setDocument('テスト文章です。')
    appState.setNlpDiagnostics([
      diagnostic('weak-1', 'style/weak-specification'),
      diagnostic('ra-1', 'wording/ra-nuki'),
      diagnostic('redundant-1', 'wording/redundancy', 'warning')
    ])

    appState.setSmellFilter('weak-specification')
    expect(appState.filteredDiagnostics().map((d) => d.id)).toEqual(['weak-1'])

    // 同じスメルをもう一度選ぶと解除される
    appState.toggleSmellFilter('weak-specification')
    expect(appState.smellFilter()).toBeNull()
    expect(appState.filteredDiagnostics().map((d) => d.id)).toEqual([
      'weak-1',
      'ra-1',
      'redundant-1'
    ])
  })

  test('combines with the severity filter and exposes matching counts', () => {
    appState.setDocument('テスト文章です。')
    appState.setNlpDiagnostics([
      diagnostic('weak-1', 'style/weak-specification'),
      diagnostic('redundant-1', 'wording/redundancy', 'warning'),
      diagnostic('redundant-2', 'wording/redundancy')
    ])

    appState.toggleSmellFilter('redundant-expression')
    expect(appState.filteredCounts()).toEqual({ error: 0, warning: 1, info: 1 })

    appState.setSeverityFilter('warning')
    expect(appState.filteredDiagnostics().map((d) => d.id)).toEqual(['redundant-1'])
  })

  test('switching to another smell replaces the filter', () => {
    appState.setDocument('テスト文章です。')
    appState.setNlpDiagnostics([
      diagnostic('weak-1', 'style/weak-specification'),
      diagnostic('redundant-1', 'wording/redundancy')
    ])

    appState.toggleSmellFilter('weak-specification')
    appState.toggleSmellFilter('redundant-expression')
    expect(appState.smellFilter()).toBe('redundant-expression')
    expect(appState.filteredDiagnostics().map((d) => d.id)).toEqual(['redundant-1'])
  })
})
