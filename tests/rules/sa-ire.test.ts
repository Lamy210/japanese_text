import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const id = 'wording/sa-ire'
const check = (text: string) => runSingleRule(id, text, testConfig())

describe('wording/sa-ire: さ入れ言葉', () => {
  test.each([
    ['行かさせていただきます', '行かせていただ'],
    ['読まさせてもらいました', '読ませてもら'],
    ['休まさせてください', '休ませてくださ'],
    ['書かさせてほしい', '書かせてほし'],
    ['待たさせてみた', '待たせてみ'],
    ['作らさせておく', '作らせてお'],
    ['使わさせてしまった', '使わせてしま'],
    ['話ささせて', '話させて'],
    ['買わさせたい', '買わせたい'],
    ['思わさせない', '思わせない'],
    ['言わさせます', '言わせます'],
    ['取らさせません', '取らせません'],
    ['やらさせました', 'やらせました'],
    ['歩かさせなかった', '歩かせなかった'],
    ['働かさせている', '働かせて'],
    ['頑張らさせてください', '頑張らせてくださ']
  ])('「%s」を検出し「%s」を提案する', (form, expected) => {
    const text = `次は${form}。`
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    // 補助動詞の一部は提案範囲の外側に残るため、一致範囲は入力の先頭部分であることを確認する
    expect(form.startsWith(text.slice(d.start, d.end))).toBe(true)
    expect(d.ruleId).toBe(id)
    expect(d.fixKind).toBe('suggestion')
    expect(d.replacement).toBe(expected)
    // 提案であり自動修正はしない
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('複数の検出を位置順に返す', () => {
    const text = '行かさせて、読まさせて。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('行かさせて')
    expect(text.slice(diagnostics[1]!.start, diagnostics[1]!.end)).toBe('読まさせて')
  })

  test('正しい使役形は検出しない', () => {
    expect(check('行かせてください。')).toEqual([])
    expect(check('読ませてもらった。')).toEqual([])
    expect(check('休ませてください。')).toEqual([])
    expect(check('話させてください。')).toEqual([])
    expect(check('笑わせてください。')).toEqual([])
  })

  test('一段動詞と「する」の使役形は検出しない', () => {
    expect(check('食べさせてください。')).toEqual([])
    expect(check('見させていただきます。')).toEqual([])
    expect(check('説明させていただきます。')).toEqual([])
    expect(check('参加させていただきます。')).toEqual([])
  })

  test('コード・URL内の表現は検出しない', () => {
    expect(check('`行かさせて` はコード例です。')).toEqual([])
    expect(check('```text\n行かさせて\n```')).toEqual([])
    expect(check('https://example.com/行かさせて')).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '🚀行かさせて。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(text.indexOf('行か'))
    expect(d.end).toBe(d.start + '行かさせて'.length)
    expect(d.replacement).toBe('行かせて')
  })

  test('general / technical / strict プリセットで有効になる', () => {
    for (const name of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(name)?.rules[id]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
