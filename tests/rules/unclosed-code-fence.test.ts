import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/unclosed-code-fence'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/unclosed-code-fence', () => {
  test('閉じられていないコードフェンスを報告する', () => {
    const text = '本文です。\n```ts\nconst x = 1\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('```ts')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('閉じられていません')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('~ フェンスも検出する', () => {
    expect(run('~~~\ncode\n')).toHaveLength(1)
  })

  test('閉じられたフェンスは報告しない', () => {
    expect(run('```ts\nconst x = 1\n```\n')).toEqual([])
  })

  test('本文中に複数の正しいフェンスと1つの閉じ忘れ', () => {
    const text = '```\na\n```\n本文\n~~~\nb\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('~~~')
  })

  test('開始より長い終了フェンスで閉じる', () => {
    expect(run('```\ncode\n````\n')).toEqual([])
  })

  test('異なる文字では閉じない', () => {
    const diagnostics = run('```\ncode\n~~~\n')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('```')
  })

  test('終了フェンスの後ろに文字がある場合は閉じたとみなさない', () => {
    expect(run('```\ncode\n``` x\n')).toHaveLength(1)
  })

  test('3スペースまでのインデントはフェンスとして扱う', () => {
    const text = '   ```\ncode\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('```')
  })

  test('4スペースのインデントはフェンスではない', () => {
    expect(run('    ```\ncode\n')).toEqual([])
  })

  test('インラインコードのバッククォートは対象外', () => {
    expect(run('`const x = 1` を確認してください。')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀\n```\ncode\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('```'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + 3)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
