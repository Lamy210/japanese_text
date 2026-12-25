import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/reversed-number-range'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/reversed-number-range', () => {
  test('下限が上限より大きい範囲を報告する', () => {
    const text = '20以上10以下の値を入力してください。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('20以上10以下')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('下限が上限を超えています')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('正しい範囲は報告しない', () => {
    expect(run('10以上20以下の値を入力してください。')).toEqual([])
  })

  test('同じ値で両端を含む範囲は有効', () => {
    expect(run('10以上10以下')).toEqual([])
  })

  test('同じ値で未満を含むと空範囲として報告する', () => {
    const diagnostics = run('10以上10未満')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('空になっています')
  })

  test('超と以下で下限と上限が同じなら報告する', () => {
    expect(run('10超10以下')).toHaveLength(1)
  })

  test('下限が上限より大きく未満を使う場合も報告する', () => {
    expect(run('20以上10未満')).toHaveLength(1)
  })

  test('小数でも判定する', () => {
    expect(run('5.5以上5.2以下')).toHaveLength(1)
    expect(run('5.2以上5.5以下')).toEqual([])
  })

  test('全角数字でも判定する', () => {
    const text = '２０以上１０以下'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe(text)
  })

  test('スペースを挟んでも判定する', () => {
    expect(run('20 以上 10 以下')).toHaveLength(1)
  })

  test('複数の範囲を位置順に報告する', () => {
    const diagnostics = run('30以上20以下と5未満1超は無効です。')
    expect(diagnostics).toHaveLength(1)
    const diagnostics2 = run('30以上20以下、15以上10以下')
    expect(diagnostics2).toHaveLength(2)
    expect(diagnostics2[0]!.start).toBeLessThan(diagnostics2[1]!.start)
  })

  test('インラインコード内は対象外', () => {
    expect(run('`20以上10以下` は例です。')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\n20以上10以下\n```\n本文')).toEqual([])
  })

  test('URL内は対象外', () => {
    expect(run('https://example.com/20以上10以下')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀20以上10以下'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('20'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + '20以上10以下'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
