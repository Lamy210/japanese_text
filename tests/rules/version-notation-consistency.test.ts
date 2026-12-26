import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'typography/version-notation-consistency'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('typography/version-notation-consistency', () => {
  test('v と ver の混在で少数派を報告する', () => {
    const text = 'v1.2 と v1.3 を使います。ver.2.0 も使います。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('ver.2.0')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('バージョン表記の混在')
    expect(d.message).toContain('v1.2')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('多数派が ver なら v を報告する', () => {
    const text = 'ver.1.0 と ver.1.1 と v1.2'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('v1.2')
  })

  test('version 10.0 形式も検出する', () => {
    const text = 'v1.0 と version 10.0'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('version 10.0')
  })

  test('同数の場合は v を優先する', () => {
    const text = 'ver.1.0 と v2.0'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('ver.1.0')
  })

  test('同じ表記なら報告しない', () => {
    expect(run('v1.0 と v2.0 と v3.0')).toEqual([])
  })

  test('バージョンが1つだけなら報告しない', () => {
    expect(run('v1.0 を使います。')).toEqual([])
  })

  test('英数字の一部は対象外', () => {
    expect(run('dev1.2 と IPv4 と v1.2')).toEqual([])
  })

  test('大文字 V も v として扱う', () => {
    expect(run('V1.0 と ver.2.0')).toHaveLength(1)
  })

  test('インラインコード内は対象外', () => {
    expect(run('`ver.1.0` と v1.0')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\nver.1.0\n```\n本文は v1.0 です。')).toEqual([])
  })

  test('URL内は対象外', () => {
    expect(run('https://example.com/ver.1.0 と v1.0')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀 v1.0 と ver.2.0'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('ver.2.0'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + 'ver.2.0'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
