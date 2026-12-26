import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'typography/date-format-consistency'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('typography/date-format-consistency', () => {
  test('年月日形式とスラッシュ形式の混在を報告する', () => {
    const text = '2026年12月1日に開始します。締切は2026/12/10です。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('2026/12/10')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('日付表記の混在')
    expect(d.message).toContain('2026年12月1日')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('ハイフン形式と年月日形式の混在を報告する', () => {
    const text = '2026年12月1日と2026-12-10'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('2026-12-10')
  })

  test('多数派が年月日形式なら少数派のスラッシュとハイフンを報告する', () => {
    const text = '2026年12月1日、2026年12月2日、2026/12/3、2026-12-4'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics.map((d) => text.slice(d.start, d.end))).toEqual(['2026/12/3', '2026-12-4'])
  })

  test('同数なら年月日形式を多数派として扱う', () => {
    const text = '2026/12/01 と 2026年12月1日'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('2026/12/01')
  })

  test('単一形式のみなら報告しない', () => {
    expect(run('2026年12月1日と2026年12月10日')).toEqual([])
    expect(run('2026/12/01 と 2026/12/10')).toEqual([])
    expect(run('2026-12-01 と 2026-12-10')).toEqual([])
  })

  test('日付が1件だけなら報告しない', () => {
    expect(run('2026/12/01 に開始します。')).toEqual([])
  })

  test('存在しない日付は扱わない', () => {
    expect(run('2026年2月30日と2026/13/01')).toEqual([])
  })

  test('桁数の境界を壊す数値列は扱わない', () => {
    expect(run('92026/12/01 と 2026年12月1日')).toEqual([])
    expect(run('2026/12/011 と 2026年12月1日')).toEqual([])
  })

  test('インラインコード・コードブロック・URL 内は対象外', () => {
    expect(run('`2026/12/01` と 2026年12月1日')).toEqual([])
    expect(run('```\n2026/12/01\n```\n2026年12月1日')).toEqual([])
    expect(run('https://example.com/2026/12/01 と 2026年12月1日')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀2026年12月1日と2026/12/10'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('2026/12/10'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + '2026/12/10'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
