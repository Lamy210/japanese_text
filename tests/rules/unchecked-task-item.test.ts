import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/unchecked-task-item'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/unchecked-task-item', () => {
  test('未完了のチェックボックスを報告する', () => {
    const text = '- [ ] 設計書をレビューする'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('[ ]')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('未完了のチェックボックス')
    expect(d.message).toContain('設計書をレビューする')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('完了済みの [x] と [X] は報告しない', () => {
    expect(run('- [x] 設計書をレビューする\n- [X] テストを追加する')).toEqual([])
  })

  test('番号付きタスクリストにも対応する', () => {
    expect(run('1. [ ] 最初の作業')).toHaveLength(1)
    expect(run('2) [ ] 次の作業')).toHaveLength(1)
  })

  test('インデントされたタスクリストに対応する', () => {
    expect(run('  - [ ] インデントした作業')).toHaveLength(1)
  })

  test('4スペース以上のインデントは対象外', () => {
    expect(run('    - [ ] コード扱いの行')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```md\n- [ ] 例\n```\n')).toEqual([])
  })

  test('インラインコード内の [ ] は対象外', () => {
    expect(run('書式は `- [ ] 項目` です。')).toEqual([])
  })

  test('通常の箇条書きは対象外', () => {
    expect(run('- 普通の項目\n- [注意] 別の記法')).toEqual([])
  })

  test('複数を位置順に報告する', () => {
    const text = '- [ ] 一つ目\n- [x] 完了\n- [ ] 二つ目'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('長い項目のメッセージは省略する', () => {
    const diagnostics = run('- [ ] とても長い説明文の項目がここに続いていきます')
    expect(diagnostics[0]!.message).toContain('…')
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀\n- [ ] 作業'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('[ ]'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + 3)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
