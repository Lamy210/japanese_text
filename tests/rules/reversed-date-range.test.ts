import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/reversed-date-range'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/reversed-date-range', () => {
  test('開始日が終了日より後の範囲を報告する', () => {
    const text = '2026年12月10日〜2026年12月1日の期間で実施します。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('2026年12月10日〜2026年12月1日')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('開始が終了より後')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test.each(['〜', '～', '~', '－', '-', 'から'])('区切り %s でも検出する', (sep) => {
    expect(run(`2026年12月10日${sep}2026年12月1日`)).toHaveLength(1)
  })

  test('正しい順序の範囲は報告しない', () => {
    expect(run('2026年12月1日〜2026年12月10日の期間で実施します。')).toEqual([])
  })

  test('同じ日付の範囲は報告しない', () => {
    expect(run('2026年12月1日〜2026年12月1日')).toEqual([])
  })

  test('年をまたぐ正しい範囲は報告しない', () => {
    expect(run('2026年12月20日〜2027年1月5日')).toEqual([])
  })

  test('年をまたぐ逆順の範囲は報告する', () => {
    expect(run('2027年1月5日〜2026年12月20日')).toHaveLength(1)
  })

  test('年を省略した範囲は判定しない', () => {
    expect(run('12月10日〜12月1日')).toEqual([])
  })

  test('時刻の範囲は判定しない', () => {
    expect(run('10:00〜9:00にメンテナンスします。')).toEqual([])
  })

  test('存在しない日付を含む範囲は判定しない', () => {
    expect(run('2026年2月30日〜2026年2月1日')).toEqual([])
  })

  test('複数の範囲を位置順に報告する', () => {
    const text = '2026年12月10日〜2026年12月1日と2027年1月5日〜2026年12月20日'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('インラインコード内は対象外', () => {
    expect(run('`2026年12月10日〜2026年12月1日` は例です。')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\n2026年12月10日〜2026年12月1日\n```\n本文です。')).toEqual([])
  })

  test('URL内は対象外', () => {
    expect(run('https://example.com/2026年12月10日〜2026年12月1日 を参照。')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀2026年12月10日〜2026年12月1日'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('2026'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + '2026年12月10日〜2026年12月1日'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
