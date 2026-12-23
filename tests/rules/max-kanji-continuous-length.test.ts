import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/max-kanji-continuous-length'

describe('style/max-kanji-continuous-length', () => {
  test('flags a kanji run longer than the default limit', () => {
    const text = '国際連合安全保障理事会の決議'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('国際連合安全保障理事会')
    expect(d.start).toBe(0)
    expect(d.end).toBe(11)
    expect(d.message).toContain('11文字')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('does not flag exactly the limit', () => {
    expect(runSingleRule(id, '東京都水道局', testConfig())).toEqual([])
  })

  test('flags one character over the limit', () => {
    const text = '東京都水道局部'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe(text)
  })

  test('does not flag runs broken by kana', () => {
    expect(runSingleRule(id, '東京都の水道局', testConfig())).toEqual([])
  })

  test('respects the max option', () => {
    const config = testConfig()
    config.rules[id] = { enabled: true, severity: 'info', options: { max: 4 } }
    const text = '設定変更履歴'
    const diagnostics = runSingleRule(id, text, config)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('6文字')
    expect(diagnostics[0]!.message).toContain('上限 4文字')
  })

  test('falls back to 6 for an out-of-range max option', () => {
    const config = testConfig()
    config.rules[id] = { enabled: true, severity: 'info', options: { max: 99 } }
    const diagnostics = runSingleRule(id, '東京都水道局部', config)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('上限 6文字')
  })

  test('reports multiple runs in start order', () => {
    const text = '東京都水道局部と設定変更履歴管理'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics.map((d) => text.slice(d.start, d.end))).toEqual(['東京都水道局部', '設定変更履歴管理'])
  })

  test('does not join runs across a line break', () => {
    expect(runSingleRule(id, '東京都水道\n局部設定変更', testConfig())).toEqual([])
  })

  test('ignores inline code', () => {
    expect(runSingleRule(id, '`東京都水道局部`を確認', testConfig())).toEqual([])
  })

  test('ignores fenced code blocks', () => {
    expect(runSingleRule(id, '```\n東京都水道局部\n```', testConfig())).toEqual([])
  })

  test('ignores URLs', () => {
    expect(runSingleRule(id, 'https://example.com/東京都水道局部', testConfig())).toEqual([])
  })

  test('keeps UTF-16 offsets after a surrogate pair', () => {
    const text = '🚀東京都水道局部'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(2)
    expect(diagnostics[0]!.end).toBe(9)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('東京都水道局部')
  })

  test.each([
    ['general', 6],
    ['technical', 8],
    ['strict', 5]
  ] as const)('%s enables the rule with max %i', (name, max) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({
      enabled: true,
      severity: 'info',
      options: { max }
    })
  })

  test('minimal does not include the rule', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
