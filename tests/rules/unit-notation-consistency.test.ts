import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'typography/unit-notation-consistency'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('typography/unit-notation-consistency', () => {
  test('少数派の単位表記を報告する', () => {
    const text = '容量は 10 KB、20 KB、30 KiB です。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('KiB')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('表記の混在')
    expect(d.message).toContain('KB')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('SI 側が少数なら SI 側を報告する', () => {
    const text = '10 MiB と 20 MiB と 30 MB'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('MB')
  })

  test('同数の場合は IEC 側を報告する', () => {
    const text = '10 KB と 20 KiB'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('KiB')
  })

  test('SI のみの文書は報告しない', () => {
    expect(run('10 KB と 20 MB と 30 GB')).toEqual([])
  })

  test('IEC のみの文書は報告しない', () => {
    expect(run('10 KiB と 20 MiB と 30 GiB')).toEqual([])
  })

  test('単位を含まない文書は報告しない', () => {
    expect(run('本日の会議は中止となりました。')).toEqual([])
  })

  test('単語の一部は単位として扱わない', () => {
    expect(run('AKB48 と 10 MB')).toEqual([])
  })

  test('インラインコード内の単位は対象外', () => {
    expect(run('`10 KiB` と 10 KB')).toEqual([])
  })

  test('コードブロック内の単位は対象外', () => {
    expect(run('```txt\n10 KiB\n```\n10 KB')).toEqual([])
  })

  test('URL内の単位は対象外', () => {
    expect(run('https://example.com/10KiB と 10 KB')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀10 KB と 20 KiB'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('KiB'))
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
