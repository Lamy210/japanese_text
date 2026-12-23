import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/ordered-list-numbering'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/ordered-list-numbering', () => {
  test('項番が飛んでいる箇所を報告する', () => {
    const text = '1. 手順A\n2. 手順B\n4. 手順C'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('4.')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('2 → 4')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('連続した項番は報告しない', () => {
    expect(run('1. 手順A\n2. 手順B\n3. 手順C')).toEqual([])
  })

  test('すべて「1.」で書くスタイルは報告しない', () => {
    expect(run('1. 手順A\n1. 手順B\n1. 手順C')).toEqual([])
  })

  test('番号の繰り返しは報告しない（重複は意図的な場合がある）', () => {
    expect(run('1. 手順A\n2. 手順B\n2. 手順C\n3. 手順D')).toEqual([])
  })

  test('番号が戻る再開は新しいリストとみなす', () => {
    expect(run('1. 手順A\n2. 手順B\n1. 別の手順C\n2. 別の手順D')).toEqual([])
  })

  test('降順の番号は報告しない', () => {
    expect(run('3. 三番目\n2. 二番目\n1. 一番目')).toEqual([])
  })

  test('空行を挟むリストは別グループとして扱う', () => {
    expect(run('1. 手順A\n\n3. 手順C')).toEqual([])
  })

  test('ネストしたリストは別グループとして扱う', () => {
    expect(run('1. 親A\n2. 親B\n   1. 子C\n   2. 子D\n3. 親E')).toEqual([])
  })

  test('区切り記号が変わると別グループになる', () => {
    expect(run('1. 手順A\n2) 手順B\n3. 手順C')).toEqual([])
  })

  test('複数の飛びを位置順に報告する', () => {
    const diagnostics = run('1. A\n2. B\n4. C\n5. D\n7. E')
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(diagnostics[0]!.message).toContain('2 → 4')
    expect(diagnostics[1]!.message).toContain('5 → 7')
  })

  test('コードブロック内のリストは対象外', () => {
    expect(run('```\n1. A\n3. B\n```\n本文です。')).toEqual([])
  })

  test('本文中の数字は対象外', () => {
    expect(run('2026年は1月から始まります。')).toEqual([])
  })

  test.each(['general', 'technical', 'strict'] as const)(
    'プリセット %s で有効',
    (name) => {
      expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
    }
  )

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
