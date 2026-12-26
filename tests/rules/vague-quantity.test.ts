import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/vague-quantity'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/vague-quantity', () => {
  test.each([
    '約10件のエラーが発生しました。',
    'およそ3日かかります。',
    '大体5人で対応します。',
    '10件程度を目安にしてください。',
    '3日前後に完了します。',
    '2時間ほどで終わります。',
    '100円くらいです。',
    '5個ぐらい必要です。',
    '数十件の問い合わせがありました。',
    '数百人の参加者を見込みます。'
  ])('あいまいな数量表現を検出する: %s', (text) => {
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('あいまいな数量表現')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
    expect(d.end).toBeGreaterThan(d.start)
  })

  test('「約10件程度」のように重なる表現は1件として報告する', () => {
    const text = '約10件程度の対応を見込みます。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('約10件')
  })

  test('複数の表現を位置順に報告する', () => {
    const text = '約10件の依頼を3日程度で処理します。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('約10件')
    expect(text.slice(diagnostics[1]!.start, diagnostics[1]!.end)).toBe('3日程度')
  })

  test.each([
    '10件のエラーが発生しました。',
    '10件以上を対象にします。',
    '10件以下に抑えます。',
    'ある程度の時間がかかります。',
    '10倍の速度です。',
    '約束の時間は10時です。'
  ])('明確な数量・別の表現は報告しない: %s', (text) => {
    expect(run(text)).toEqual([])
  })

  test('インラインコード・コードブロック・URL 内は対象外', () => {
    expect(run('`約10件` は例です。')).toEqual([])
    expect(run('```\n約10件\n```\n')).toEqual([])
    expect(run('https://example.com/約10件')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀約10件のエラーが発生しました。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('約10件'))
    expect(diagnostics[0]!.end).toBe(diagnostics[0]!.start + '約10件'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
