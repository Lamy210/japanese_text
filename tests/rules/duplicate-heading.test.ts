import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/duplicate-heading'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/duplicate-heading', () => {
  test('同じ階層の重複見出しを2回目で報告する', () => {
    const text = '## 概要\n本文\n## 概要\n本文2'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('## 概要')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('重複')
    expect(d.message).toContain('1行目')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('別の親の下の同名見出しは報告しない', () => {
    const text = '## A\n### 詳細\n## B\n### 詳細'
    expect(run(text)).toEqual([])
  })

  test('階層が違えば同じ見出し名でも報告しない', () => {
    expect(run('# 詳細\n## 詳細')).toEqual([])
  })

  test('末尾の閉じ # を無視して比較する', () => {
    const text = '# 概要 #\n# 概要'
    expect(run(text)).toHaveLength(1)
  })

  test('コードフェンス内の見出しは対象外', () => {
    const text = '## 概要\n```\n## 概要\n```\n'
    expect(run(text)).toEqual([])
  })

  test('3回以上重複すると2回目と3回目を報告する', () => {
    expect(run('# 概要\n# 概要\n# 概要')).toHaveLength(2)
  })

  test('空の見出しは比較対象にしない', () => {
    expect(run('#\n#\n')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀\n## 概要\n## 概要'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.lastIndexOf('## 概要'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + '## 概要'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
