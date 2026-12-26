import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/generic-link-text'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/generic-link-text', () => {
  test.each(['こちら', 'ここ', '詳細', '詳細はこちら', 'クリック', 'もっと見る', '続きを読む', 'URL'])(
    '一般的なリンクテキストを検出する: %s',
    (label) => {
      const text = `手順は [${label}](https://example.com) を参照してください。`
      const diagnostics = run(text)
      expect(diagnostics).toHaveLength(1)
      const d = diagnostics[0]!
      expect(text.slice(d.start, d.end)).toBe(label)
      expect(d.ruleId).toBe(id)
      expect(d.message).toContain('一般的すぎます')
      expect(d.fixKind).toBe('none')
      expect(d.replacement).toBeUndefined()
    }
  )

  test('参照形式のリンクも検出する', () => {
    const text = '詳細は [こちら][ref] を参照。\n\n[ref]: https://example.com'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('こちら')
  })

  test('具体的なリンクテキストは報告しない', () => {
    expect(run('[インストール手順](https://example.com/install)')).toEqual([])
    expect(run('[APIリファレンス](https://example.com/api)')).toEqual([])
  })

  test('画像の alt は対象外', () => {
    expect(run('![こちら](https://example.com/logo.png)')).toEqual([])
  })

  test('複数のリンクを位置順に報告する', () => {
    const text = '[こちら](https://a.example) と [詳細](https://b.example)'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('こちら')
    expect(text.slice(diagnostics[1]!.start, diagnostics[1]!.end)).toBe('詳細')
  })

  test('インラインコード・コードブロック内は対象外', () => {
    expect(run('`[こちら](https://example.com)` は例です。')).toEqual([])
    expect(run('```\n[こちら](https://example.com)\n```\n')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀 [こちら](https://example.com)'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('こちら'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + 'こちら'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
