import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/empty-link-text'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/empty-link-text', () => {
  test('空のリンクテキストを報告する', () => {
    const text = '詳細は [](https://example.com) を参照してください。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('[]')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('リンクのテキストが空')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('空白だけのリンクテキストも報告する', () => {
    expect(run('[  ](https://example.com)')).toHaveLength(1)
    expect(run('[　](https://example.com)')).toHaveLength(1)
  })

  test('参照形式の空リンクも報告する', () => {
    const text = '詳細は [][ref] を参照。\n\n[ref]: https://example.com'
    expect(run(text)).toHaveLength(1)
  })

  test('テキストのある通常のリンクは報告しない', () => {
    expect(run('[詳細](https://example.com)')).toEqual([])
  })

  test('画像の空 alt は報告しない', () => {
    expect(run('![](https://example.com/logo.png)')).toEqual([])
  })

  test('リンクではない角括弧は報告しない', () => {
    expect(run('[注意] この手順は必須です。')).toEqual([])
  })

  test('インラインコード内は対象外', () => {
    expect(run('`[](url)` は空リンクの例です。')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\n[](https://example.com)\n```\n')).toEqual([])
  })

  test('複数の空リンクを位置順に報告する', () => {
    const text = '[](https://a.example) と [](https://b.example)'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀 [](https://example.com)'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('[]'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + 2)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
