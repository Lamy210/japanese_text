import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/table-columns'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/table-columns', () => {
  test('列数が足りない行を報告する', () => {
    const text = '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n| 4 | 5 |'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.ruleId).toBe(id)
    expect(text.slice(d.start, d.end)).toBe('| 4 | 5 |')
    expect(d.message).toContain('ヘッダー 3 列')
    expect(d.message).toContain('この行 2 列')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('列数が多い行も報告する', () => {
    const text = '| A | B |\n| --- | --- |\n| 1 | 2 | 3 |'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('この行 3 列')
  })

  test('すべての行の列数が揃っていれば報告しない', () => {
    expect(run('| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |')).toEqual([])
  })

  test('複数の不正行を位置順に報告する', () => {
    const text = '| A | B | C |\n| --- | --- | --- |\n| 1 |\n| 2 | 3 | 4 | 5 |'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('前後のパイプ省略形式でも列数を比較する', () => {
    expect(run('A | B\n--- | ---\n1 | 2')).toEqual([])
    const diagnostics = run('A | B\n--- | ---\n1 | 2 | 3')
    expect(diagnostics).toHaveLength(1)
  })

  test('エスケープされたパイプは区切りとして数えない', () => {
    expect(run('| A | B |\n| --- | --- |\n| a \\| b | c |')).toEqual([])
  })

  test('区切り行がないパイプ行は対象外', () => {
    expect(run('a | b\nc | d')).toEqual([])
  })

  test('空行でテーブルが終わる', () => {
    expect(run('| A | B |\n| --- | --- |\n\n| 1 |')).toEqual([])
  })

  test('コードブロック内のテーブルは対象外', () => {
    expect(run('```\n| A | B |\n| --- | --- |\n| 1 |\n```')).toEqual([])
  })

  test('引用内のテーブルは対象外', () => {
    expect(run('> | A | B |\n> | --- | --- |\n> | 1 |')).toEqual([])
  })

  test('インデントされた行のオフセットが正しい', () => {
    const text = '| A | B |\n| --- | --- |\n  | 1 |'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('| 1 |'))
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '| A | B |\n| --- | --- |\n| 🚀x |'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('| 🚀x |')
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
