import { describe, expect, test } from 'vitest'
import { getPreset } from '../../src/core/config/presets'
import { buildRuleRegistry } from '../../src/core/rules/registry'
import { formatDocument } from '../../src/core/formatter/formatter'
import { runSingleRule, runTier, testConfig } from '../helpers'

const id = 'style/paragraph-split'

function scan(text: string, minSentences = 4) {
  const config = testConfig()
  config.rules[id] = { enabled: true, severity: 'info', options: { minSentences } }
  return runSingleRule(id, text, config)
}

describe('paragraph split candidate rule', () => {
  test('detects a topic shift at a discourse starter and suggests a paragraph split', () => {
    const text = '最初に確認します。次に調査します。さらに分析します。しかし結果は異なりました。評価を行います。'
    const results = scan(text)
    expect(results).toHaveLength(1)
    expect(results[0]!.fixKind).toBe('suggestion')
    expect(results[0]!.replacement).toContain('\n\n')
    expect(results[0]!.message).toContain('5文')
    expect(results[0]!.message).toContain('話題の転換点')
  })

  test('the replacement splits the paragraph into exactly two paragraphs', () => {
    const text = '最初に確認します。次に調査します。さらに分析します。しかし結果は異なりました。評価を行います。'
    const results = scan(text)
    expect(results).toHaveLength(1)
    const replacement = results[0]!.replacement!
    const parts = replacement.split('\n\n')
    expect(parts).toHaveLength(2)
    expect(parts[0]).toContain('分析します。')
    expect(parts[1]).toContain('しかし結果は異なりました。')
  })

  test('does not trigger when paragraph has fewer sentences than minSentences', () => {
    const text = '確認します。しかし調査します。分析します。'
    expect(scan(text, 4)).toEqual([])
  })

  test('triggers when sentence count equals minSentences with a discourse marker', () => {
    const text = '確認します。調査します。分析します。しかし結果は異なりました。'
    expect(scan(text, 4)).toHaveLength(1)
  })

  test('does not suggest splitting inside headings', () => {
    const text = '# 最初に確認します。しかし調査します。さらに分析します。そして評価します。'
    expect(scan(text)).toEqual([])
  })

  test('does not suggest splitting inside list items', () => {
    const text = '- 最初に確認します。しかし調査します。さらに分析します。そして評価します。'
    expect(scan(text)).toEqual([])
  })

  test('does not suggest splitting inside blockquotes', () => {
    const text = '> 最初に確認します。しかし調査します。さらに分析します。そして評価します。'
    expect(scan(text)).toEqual([])
  })

  test('does not suggest splitting inside fenced code blocks', () => {
    const text = '```\n最初に確認します。しかし調査します。さらに分析します。そして評価します。\n```'
    expect(scan(text)).toEqual([])
  })

  test('does not combine separate paragraphs across blank lines', () => {
    const text = '確認します。調査します。\n\nしかし分析します。評価します。報告します。'
    expect(scan(text)).toEqual([])
  })

  test('does not suggest splitting when no discourse marker is present', () => {
    const text = '確認します。調査します。分析します。評価します。報告します。'
    expect(scan(text)).toEqual([])
  })

  test('reports a single candidate even when several topic shifts exist (1→2 split)', () => {
    const text = '確認します。しかし調査します。さらに分析します。また評価します。そして報告します。'
    const results = scan(text)
    expect(results).toHaveLength(1)
    expect(results[0]!.replacement!.split('\n\n')).toHaveLength(2)
  })

  test('prefers the balanced split point over an early discourse marker', () => {
    const text = '最初に確認します。次に調査します。さらに分析します。しかし結果は異なりました。評価を行います。'
    const parts = scan(text)[0]!.replacement!.split('\n\n')
    // 「次に」は2文目だが左側が短すぎるため、中央付近の「しかし」を選ぶ
    expect(parts[0]).toBe('最初に確認します。次に調査します。さらに分析します。')
    expect(parts[1]).toBe('しかし結果は異なりました。評価を行います。')
  })

  test('the diagnostic range covers the whole paragraph so the replacement applies cleanly', () => {
    const text = '最初に確認します。次に調査します。さらに分析します。しかし結果は異なりました。評価を行います。'
    const d = scan(text)[0]!
    expect(d.start).toBe(0)
    expect(d.end).toBe(text.length)
    expect(text.slice(0, d.start) + d.replacement! + text.slice(d.end)).toBe(d.replacement)
  })

  test('ignores quoted speech containing discourse markers', () => {
    const text = '確認します。「しかし調査します。」分析します。評価します。報告します。'
    // The quoted part is masked, so no unmasked discourse marker exists
    expect(scan(text)).toEqual([])
  })

  test('never auto-applies via formatDocument (suggestion only)', () => {
    const text = '最初に確認します。次に調査します。さらに分析します。しかし結果は異なりました。評価を行います。'
    const results = scan(text)
    expect(results).toHaveLength(1)
    expect(formatDocument(text, results).text).toBe(text)
  })

  test('supports configurable minSentences option', () => {
    const text = '確認します。しかし調査します。分析します。'
    expect(scan(text, 3)).toHaveLength(1)
    expect(scan(text, 4)).toEqual([])
  })

  test('registers as fast-tier informational suggestion', () => {
    const r = buildRuleRegistry(testConfig()).get(id)
    expect(r?.tier).toBe('fast')
    expect(r?.defaultSeverity).toBe('info')
    expect(r?.optionDefs).toEqual([{
      key: 'minSentences', type: 'number', label: '分割候補を出す最小文数', defaultValue: 4, min: 3, max: 10
    }])
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]).toEqual({ enabled: true, severity: 'info', options: { minSentences: 4 } })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })

  test('runs in fast tier engine without errors', () => {
    const text = '最初に確認します。次に調査します。さらに分析します。しかし結果は異なりました。評価を行います。'
    const engine = runTier(text, testConfig(), 'fast')
    expect(engine.ruleErrors).toEqual([])
    expect(engine.diagnostics.some((d) => d.ruleId === id)).toBe(true)
  })

  test('handles soft line breaks within a single paragraph', () => {
    const text = '最初に確認します。\n次に調査します。\nさらに分析します。\nしかし結果は異なりました。\n評価を行います。'
    const results = scan(text)
    expect(results).toHaveLength(1)
    expect(results[0]!.replacement).toContain('\n\n')
  })

  test('does not split inside table rows', () => {
    const text = '| 列1 | 列2 |\n|---|---|\n| 確認します。しかし調査します。さらに分析します。評価します。 | x |'
    expect(scan(text)).toEqual([])
  })
})
