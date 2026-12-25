import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/empty-table-cell'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/empty-table-cell', () => {
  test('本文行の空のセルを報告する', () => {
    const text = '| 項目 | 値 |\n| --- | --- |\n| A | 1 |\n| B |  |\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('2行目・2列目')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('すべて埋まった表は報告しない', () => {
    const text = '| 項目 | 値 |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n'
    expect(run(text)).toEqual([])
  })

  test('列数をそろえたパイプなし表も判定する', () => {
    const text = '項目 | 値 | 備考\n--- | --- | ---\nA |  | B\n'
    expect(run(text)).toHaveLength(1)
  })

  test('エスケープされたパイプは区切りにしない', () => {
    const text = '| 記号 | 意味 |\n| --- | --- |\n| a \\| b | または |\n'
    expect(run(text)).toEqual([])
  })

  test('末尾パイプは空セルとして扱わない', () => {
    const text = '| 項目 | 値 |\n| --- | --- |\n| A | 1 |\n'
    expect(run(text)).toEqual([])
  })

  test('複数の空セルを位置順に報告する', () => {
    const text = '| 項目 | 値 | 備考 |\n| --- | --- | --- |\n|  | 1 |  |\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(diagnostics[0]!.message).toContain('1列目')
    expect(diagnostics[1]!.message).toContain('3列目')
  })

  test('区切り行の空セルは報告しない', () => {
    const text = '| 項目 | 値 |\n| --- | --- |\n| A | 1 |\n'
    expect(run(text)).toEqual([])
  })

  test('コードブロック内の表は対象外', () => {
    const text = '```\n| 項目 | 値 |\n| --- | --- |\n| A |  |\n```\n'
    expect(run(text)).toEqual([])
  })

  test('引用内の表は対象外', () => {
    const text = '> | 項目 | 値 |\n> | --- | --- |\n> | A |  |\n'
    expect(run(text)).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '| 項目 | 値 |\n| --- | --- |\n| 🚀 |  |\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const lineStart = text.indexOf('| 🚀')
    expect(diagnostics[0]!.start).toBeGreaterThan(lineStart)
    expect(diagnostics[0]!.start).toBeLessThan(text.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
