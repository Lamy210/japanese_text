import { describe, expect, test } from 'vitest'
import { describeDiagnostic } from '../../src/core/diagnostic-insight'
import type { Diagnostic } from '../../src/core/types'

function makeDiagnostic(overrides: Partial<Diagnostic>): Diagnostic {
  return {
    id: 'x@0-1',
    ruleId: 'style/sentence-split',
    severity: 'info',
    message: 'message',
    start: 0,
    end: 1,
    line: 1,
    column: 1,
    fixKind: 'none',
    source: 'core',
    ...overrides
  }
}

describe('describeDiagnostic', () => {
  test('スメル分類があるルールはスメル名と影響説明を返す', () => {
    const insight = describeDiagnostic(makeDiagnostic({ ruleId: 'style/sentence-split' }))
    expect(insight.category).toBe('長い文')
    expect(insight.impact).toContain('一文が長く')
    expect(insight.semanticRisk).toBe('low')
    expect(insight.confidence).toBe('low')
  })

  test('Safe Fix は意味変更リスクなし・信頼度高い', () => {
    const insight = describeDiagnostic(makeDiagnostic({
      ruleId: 'typography/punctuation',
      severity: 'warning',
      fixKind: 'safe',
      replacement: '、'
    }))
    expect(insight.category).toBe('表記・体裁')
    expect(insight.semanticRisk).toBe('none')
    expect(insight.confidence).toBe('high')
    expect(insight.effect).toContain('安全に修正')
  })

  test('置換付き Suggestion は意味変更リスク中・差分確認を促す', () => {
    const insight = describeDiagnostic(makeDiagnostic({
      ruleId: 'wording/redundancy',
      severity: 'info',
      fixKind: 'suggestion',
      replacement: '短縮'
    }))
    expect(insight.category).toBe('冗長表現')
    expect(insight.semanticRisk).toBe('medium')
    expect(insight.semanticRiskLabel).toContain('差分を確認')
    expect(insight.effect).toContain('差分を確認')
  })

  test('置換なし Suggestion は低リスク・信頼度は重要度に従う', () => {
    const insight = describeDiagnostic(makeDiagnostic({
      ruleId: 'wording/simple-ppdb',
      severity: 'warning',
      fixKind: 'suggestion'
    }))
    expect(insight.category).toBe('言い換え候補')
    expect(insight.semanticRisk).toBe('low')
    expect(insight.confidence).toBe('medium')
  })

  test('error や textlint 由来は信頼度が高い', () => {
    expect(describeDiagnostic(makeDiagnostic({ severity: 'error' })).confidence).toBe('high')
    expect(describeDiagnostic(makeDiagnostic({ source: 'textlint', severity: 'info' })).confidence).toBe('high')
  })

  test('ラベルが日本語で返る', () => {
    const insight = describeDiagnostic(makeDiagnostic({ ruleId: 'markdown/table-columns', severity: 'warning' }))
    expect(insight.semanticRiskLabel.length).toBeGreaterThan(0)
    expect(insight.confidenceLabel).toBe('中')
  })

  test('ルール固有の改善効果メッセージを返す', () => {
    const redundancy = describeDiagnostic(makeDiagnostic({
      ruleId: 'wording/redundancy',
      fixKind: 'suggestion',
      replacement: '確認する'
    }))
    expect(redundancy.effect).toContain('重複した語句を削る')

    const sentenceSplit = describeDiagnostic(makeDiagnostic({ ruleId: 'style/sentence-split' }))
    expect(sentenceSplit.effect).toContain('長い文を区切る')

    const raNuki = describeDiagnostic(makeDiagnostic({ ruleId: 'wording/ra-nuki', fixKind: 'suggestion', replacement: '見られる' }))
    expect(raNuki.effect).toContain('標準的な可能表現')
  })
})
