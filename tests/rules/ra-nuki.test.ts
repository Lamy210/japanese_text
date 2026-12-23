import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const id = 'wording/ra-nuki'
const check = (text: string) => runSingleRule(id, text, testConfig())

describe('wording/ra-nuki: ら抜き言葉', () => {
  test.each([
    ['見れる', '見られる'],
    ['食べれる', '食べられる'],
    ['寝れる', '寝られる'],
    ['起きれる', '起きられる'],
    ['来れる', '来られる'],
    ['出れる', '出られる'],
    ['着れる', '着られる'],
    ['覚えれる', '覚えられる'],
    ['考えれる', '考えられる'],
    ['教えれる', '教えられる'],
    ['止めれる', '止められる'],
    ['決めれる', '決められる'],
    ['調べれる', '調べられる'],
    ['始めれる', '始められる']
  ])('「%s」を検出し「%s」を提案する', (form, expected) => {
    const text = `この本は${form}。`
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe(form)
    expect(d.ruleId).toBe(id)
    expect(d.fixKind).toBe('suggestion')
    expect(d.replacement).toBe(expected)
    // 提案であり自動修正はしない
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test.each([
    ['食べれない', '食べられない'],
    ['起きれた', '起きられた'],
    ['来れます', '来られます'],
    ['寝れて', '寝られて'],
    ['出れれば', '出られれば'],
    ['調べれました', '調べられました'],
    ['考えれませんでした', '考えられませんでした']
  ])('活用した形「%s」でも「%s」を提案する', (form, expected) => {
    const diagnostics = check(`今日は${form}。`)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.replacement).toBe(expected)
  })

  test('標準的な形は検出しない', () => {
    expect(check('この本は見られる。')).toEqual([])
    expect(check('これは食べられない。')).toEqual([])
    expect(check('明日は起きられる。')).toEqual([])
  })

  test('「れる」で終わる正しい動詞は検出しない', () => {
    expect(check('糸が切れる。')).toEqual([])
    expect(check('約束を忘れる。')).toEqual([])
    expect(check('新しい命が生まれる。')).toEqual([])
    expect(check('木が倒れる。')).toEqual([])
    expect(check('この土地に慣れる。')).toEqual([])
  })

  test('ら抜きの「れ」の後ろに語尾がない場合は検出しない', () => {
    // 「見れ」は命令形として正しい
    expect(check('もっと前を見れ。')).toEqual([])
  })

  test('コード・URL内の表現は検出しない', () => {
    expect(check('`見れる` はコード例です。')).toEqual([])
    expect(check('```text\n食べれる\n```')).toEqual([])
    expect(check('https://example.com/見れる')).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '🚀見れる。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('見れる'))
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
