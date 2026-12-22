import { describe, expect, test } from 'vitest'
import type { Diagnostic } from '../../src/core/types'
import { appState } from '../../src/state/app-state'

function nlpDiagnostic(id: string, start = 0, end = 5): Diagnostic {
  return {
    id,
    ruleId: 'wording/simple-ppdb',
    severity: 'info',
    message: 'NLP由来の診断',
    start,
    end,
    line: 1,
    column: start + 1,
    fixKind: 'suggestion',
    replacement: '候補',
    source: 'core'
  }
}

describe('NLP diagnostics are revision-gated', () => {
  test('are dropped as soon as the document changes', () => {
    appState.setDocument('最初の文章です。')
    appState.setNlpDiagnostics([nlpDiagnostic('nlp-1')])
    expect(appState.nlpDiagnostics().map((d) => d.id)).toEqual(['nlp-1'])
    expect(appState.diagnostics().map((d) => d.id)).toContain('nlp-1')

    // 本文が変わったら古い位置の診断は即座に無効
    appState.setDocument('次の文章です。')
    expect(appState.nlpDiagnostics()).toEqual([])
    expect(appState.diagnostics().map((d) => d.id)).not.toContain('nlp-1')
  })

  test('can be recorded again for the new revision', () => {
    appState.setDocument('別の文章です。')
    appState.setNlpDiagnostics([nlpDiagnostic('nlp-2', 0, 2)])
    expect(appState.nlpDiagnostics().map((d) => d.id)).toEqual(['nlp-2'])
    expect(appState.diagnostics().map((d) => d.id)).toContain('nlp-2')
  })

  test('are cleared when the document context is reset', () => {
    appState.setDocument('リセット前です。')
    appState.setNlpDiagnostics([nlpDiagnostic('nlp-3')])
    expect(appState.nlpDiagnostics()).toHaveLength(1)

    appState.resetDiagnosticsForDocumentContext()
    expect(appState.nlpDiagnostics()).toEqual([])
  })
})
