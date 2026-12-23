/**
 * typography/repeated-punctuation のテスト
 *
 * 正規化の正しさ、境界、マスク、サロゲートペア、プリセット適用を検証する。
 */
import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const id = 'typography/repeated-punctuation'

function run(text: string) {
  return runSingleRule(id, text, testConfig())
}

describe('typography/repeated-punctuation', () => {
  test.each([
    ['確認後、、対応してください。', '、、', '、'],
    ['完了しました。。', '。。', '。'],
    ['完了しました、。', '、。', '。'],
    ['完了しました。、', '。、', '。'],
    ['、、、', '、、、', '、'],
    ['。。。', '。。。', '。'],
    ['、。。、', '、。。、', '。'],
  ])('%s の「%s」を「%s」に正規化する', (text, runText, expected) => {
    const diags = run(text)
    expect(diags.length).toBe(1)
    const d = diags[0]!
    expect(text.slice(d.start, d.end)).toBe(runText)
    expect(d.ruleId).toBe(id)
    expect(d.fixKind).toBe('safe')
    expect(d.replacement).toBe(expected)
    expect(d.message).toContain(runText)
    expect(d.message).toContain(expected)
  })

  test('Safe Fix として収集される', () => {
    const diags = run('確認後、、対応してください。')
    const fixes = collectSafeFixes(diags)
    expect(fixes).toHaveLength(1)
    expect(fixes[0]!.replacement).toBe('、')
  })

  test('複数の連続を位置順に報告する', () => {
    const text = '確認後、、対応しました。。'
    const diags = run(text)
    expect(diags.map((d) => text.slice(d.start, d.end))).toEqual(['、、', '。。'])
  })

  test.each([
    '問題ありません。',
    'びっくりしました！？',
    '待って……',
    '読点、と句点。は1つずつ。',
  ])('正常な文は検出しない: %s', (text) => {
    expect(run(text)).toEqual([])
  })

  test('インラインコード内は検出しない', () => {
    expect(run('`、、` は連続した読点です。')).toEqual([])
  })

  test('コードブロック内は検出しない', () => {
    expect(run('```\n、、。\n```\n本文です。')).toEqual([])
  })

  test('URL内は検出しない', () => {
    expect(run('https://example.com/a、、b を参照。')).toEqual([])
  })

  test('サロゲートペアの後でもUTF-16オフセットが正しい', () => {
    const text = '🚀確認後、、対応。'
    const diags = run(text)
    expect(diags.length).toBe(1)
    expect(diags[0]!.start).toBe(text.indexOf('、、'))
    expect(diags[0]!.end).toBe(text.indexOf('、、') + 2)
  })

  test('general/technical/minimal は warning、strict は error で有効', () => {
    expect(getPreset('general')?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
    expect(getPreset('technical')?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
    expect(getPreset('minimal')?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
    expect(getPreset('strict')?.rules[id]).toMatchObject({ enabled: true, severity: 'error' })
  })
})
