import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/date-weekday-mismatch'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/date-weekday-mismatch', () => {
  test('曜日が実際と異なる日付を報告する', () => {
    const text = '2026年12月25日（木）までに対応します。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('2026年12月25日（木）')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('金曜日')
    expect(d.message).toContain('一致しません')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('正しい曜日は報告しない', () => {
    expect(run('2026年12月25日（金）までに対応します。')).toEqual([])
  })

  test.each([
    ['2026年1月1日(木)', '半角括弧'],
    ['2026年1月1日（ 木 ）', '括弧内の空白'],
    ['2026年1月1日（木曜）', '曜付き'],
    ['2026年1月1日（木曜日）', '曜日付き'],
  ])('正しい曜日の表記ゆれは報告しない: %s (%s)', (text) => {
    expect(run(text)).toEqual([])
  })

  test('存在しない日付を報告する', () => {
    const text = '2026年2月30日（月）に締め切りです。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('存在しない日付')
    expect(diagnostics[0]!.fixKind).toBe('none')
  })

  test('閏年の2月29日は正しい曜日なら報告しない', () => {
    expect(run('2024年2月29日（木）は閏日です。')).toEqual([])
  })

  test('平年の2月29日は存在しない日付として報告する', () => {
    const diagnostics = run('2025年2月29日（土）の予定です。')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('存在しない日付')
  })

  test('複数の日付を位置順に報告する', () => {
    const text = '2026年1月1日（金）と2026年12月25日（木）を確認します。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(diagnostics[0]!.message).toContain('木曜日')
    expect(diagnostics[1]!.message).toContain('金曜日')
  })

  test('年のない日付は判定しない', () => {
    expect(run('12月25日（木）までに対応します。')).toEqual([])
  })

  test('インラインコード内は対象外', () => {
    expect(run('`2026年12月25日（木）` は例です。')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\n2026年12月25日（木）\n```\n本文です。')).toEqual([])
  })

  test('URL内は対象外', () => {
    expect(run('参考: https://example.com/2026年12月25日（木） を開いてください。')).toEqual([])
  })

  test('サロゲートペアがあってもUTF-16オフセットがずれない', () => {
    const text = '🚀2026年12月25日（木）'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(text.indexOf('2026'))
    expect(d.end).toBe(d.start + '2026年12月25日（木）'.length)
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
