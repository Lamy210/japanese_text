import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'
import { getProseSmellForRule, IMPLEMENTED_SMELLS } from '../../src/core/rules/smell-mapping'
import { getIntentMapForRule } from '../../src/core/refactor/intent-registry'

const id = 'style/weak-specification'
const check = (text: string) => runSingleRule(id, text, testConfig())

describe('style/weak-specification: 弱い仕様表現', () => {
  test.each([
    ['適切に処理する。', '適切に'],
    ['適切な設定を行う。', '適切な'],
    ['必要に応じて再実行する。', '必要に応じて'],
    ['原則として今回は省略する。', '原則として'],
    ['基本的に同じ処理である。', '基本的に'],
    ['可能な限りまとめて送信する。', '可能な限り'],
    ['できる限り早く返す。', 'できる限り'],
    ['迅速に連絡する。', '迅速に'],
    ['早急に対応する。', '早急に'],
    ['速やかに再起動する。', '速やかに'],
    ['随時ログを確認する。', '随時'],
    ['柔軟に変更できる。', '柔軟に'],
    ['十分に検証する。', '十分に'],
    ['しっかりと確認する。', 'しっかりと'],
    ['暗号化が望ましい。', '望ましい'],
    ['場合によっては省略する。', '場合によっては'],
    ['極力小さくする。', '極力']
  ])('「%s」から「%s」を検出する', (text, phrase) => {
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe(phrase)
    expect(d.ruleId).toBe(id)
    // 空欄テンプレートを suggestion として提示する（自動適用はされない）
    expect(d.fixKind).toBe('suggestion')
    expect(d.alternatives).toBeDefined()
    expect(d.alternatives!.length).toBeGreaterThanOrEqual(1)
    expect(d.alternatives![0]).toMatch(/^\[/)
    expect(d.replacement).toBeUndefined()
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('同じ文内の複数の弱い表現を位置順に検出する', () => {
    const text = '必要に応じて適切に処理する。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('必要に応じて')
    expect(text.slice(diagnostics[1]!.start, diagnostics[1]!.end)).toBe('適切に')
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('同じ表現の複数出現をそれぞれ検出する', () => {
    const text = '原則としてAを適用し、原則としてBも適用する。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).not.toBe(diagnostics[1]!.start)
  })

  test('具体的な基準がある文は検出しない', () => {
    expect(check('応答時間は10秒以内とする。')).toEqual([])
    expect(check('例外は管理者のみ許可する。')).toEqual([])
    expect(check('最大3回まで再試行する。')).toEqual([])
  })

  test('否定的な複合語の一部は検出しない', () => {
    expect(check('不適切に設定されている。')).toEqual([])
    expect(check('不十分にしか検証していない。')).toEqual([])
  })

  test('コード・URL内の表現は検出しない', () => {
    expect(check('`適切に` はコード例です。')).toEqual([])
    expect(check('```text\n必要に応じて\n```')).toEqual([])
    expect(check('https://example.com/適切に')).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '🚀適切に処理する。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('適切に'))
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })

  test('Prose Smell「曖昧な要件」にマップされる', () => {
    expect(getProseSmellForRule(id)).toBe('weak-specification')
    expect(IMPLEMENTED_SMELLS).toContain('weak-specification')
  })

  test('P2-5: テンプレートはプレースホルダーのみで数値や日付を捏造しない', () => {
    const diagnostics = check('適切に処理する。必要に応じて変更する。')
    expect(diagnostics.length).toBeGreaterThanOrEqual(2)
    for (const d of diagnostics) {
      expect(d.fixKind).toBe('suggestion')
      expect(d.alternatives).toBeDefined()
      // replacement は設定しない（ピッカーUI用 alternatives のみ）
      expect(d.replacement).toBeUndefined()
      for (const alt of d.alternatives!) {
        // 角括弧のプレースホルダーを含む
        expect(alt).toMatch(/\[.+\]/)
        // 具体的な数値や日付を含まない
        expect(alt).not.toMatch(/\d{4}[-\/年]/)
        expect(alt).not.toMatch(/\d+[%％秒分時間回個件]/)
      }
    }
  })

  test('P2-5: 候補の意図は plainer として登録されている', () => {
    const diagnostics = check('適切に処理する。')
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.alternatives).toBeDefined()
    const intentMap = getIntentMapForRule(id, '適切に', d.alternatives!)
    expect(intentMap).toBeDefined()
    for (const alt of d.alternatives!) {
      expect(intentMap!.get(alt)).toBe('plainer')
    }
  })
})
