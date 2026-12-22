import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const id = 'wording/double-negative'
const check = (text: string) => runSingleRule(id, text, testConfig())

describe('wording/double-negative: 二重否定', () => {
  test.each([
    ['問題がないことはない。', 'ないことはない'],
    ['できない事は無い。', 'ない事は無い'],
    ['使えないわけではない。', 'ないわけではない'],
    ['使わない訳でもありません。', 'ない訳でもありません'],
    ['できないものではない。', 'ないものではない'],
    ['効果がないとは言えない。', 'ないとは言えない'],
    ['起こらないとは言い切れません。', 'ないとは言い切れません'],
    ['間に合わないとは限らない。', 'ないとは限らない'],
    ['関係がないでもない。', 'ないでもない']
  ])('「%s」から「%s」を検出する', (text, phrase) => {
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe(phrase)
    expect(d.ruleId).toBe(id)
    // 婉曲・強調の意図的な用法もあるため自動修正はしない
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('同じ文内の複数の二重否定を位置順に検出する', () => {
    const text = 'できないことはないが、使えないわけではない。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('ないことはない')
    expect(text.slice(diagnostics[1]!.start, diagnostics[1]!.end)).toBe('ないわけではない')
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('同じ表現の複数出現をそれぞれ検出する', () => {
    const text = 'Aがないことはない。Bもないことはない。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).not.toBe(diagnostics[1]!.start)
  })

  test('定型の義務・不可避表現は検出しない', () => {
    expect(check('確認せざるを得ない。')).toEqual([])
    expect(check('再実行しなければならない。')).toEqual([])
  })

  test('単独の否定や過去の否定は検出しない', () => {
    expect(check('問題はない。')).toEqual([])
    expect(check('行ったことはない。')).toEqual([])
    expect(check('高くはない。')).toEqual([])
    expect(check('多くはない。')).toEqual([])
  })

  test('コード・URL内の表現は検出しない', () => {
    expect(check('`ないことはない` はコード例です。')).toEqual([])
    expect(check('```text\nないわけではない\n```')).toEqual([])
    expect(check('https://example.com/ないとは限らない')).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '🚀ないことはない。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('ないことはない'))
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
