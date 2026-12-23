import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/ambiguous-subject'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/ambiguous-subject', () => {
  test('「が」が2つ続く心理述語の文を報告する', () => {
    const text = '太郎が花子が好きです。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('太郎が花子が好き')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('主語が2つ')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('嫌いでも同じように報告する', () => {
    const [d] = run('私が彼女が嫌いです。')
    expect(d!.message).toContain('主語が2つ')
  })

  test('主題が「は」の文は報告しない', () => {
    expect(run('太郎は花子が好きです。')).toEqual([])
    expect(run('私は彼が好きです。')).toEqual([])
  })

  test('「が」が1つだけの文は報告しない', () => {
    expect(run('リンゴが赤いです。')).toEqual([])
    expect(run('太郎が好きな人と話しました。')).toEqual([])
  })

  test('対象が「を」で示されている文は報告しない', () => {
    expect(run('彼が花子を好きです。')).toEqual([])
  })

  test('インラインコード内は対象外', () => {
    expect(run('`太郎が花子が好き` は例です。')).toEqual([])
  })

  test('サロゲートペアがあってもUTF-16オフセットがずれない', () => {
    const text = '🚀一文目です。太郎が花子が好きです。'
    const [d] = run(text)
    expect(d!.start).toBe(text.indexOf('太郎'))
  })

  test.each(['general', 'technical', 'strict'] as const)(
    'プリセット %s で有効',
    (name) => {
      expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
    }
  )

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
