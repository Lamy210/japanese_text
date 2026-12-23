import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'typography/katakana-long-vowel'

describe(id, () => {
  test('少数派の長音表記を置換候補付きで報告する', () => {
    const text = 'サーバを再起動し、サーバーの設定を確認します。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    const [d] = diagnostics
    const word = 'サーバー'
    const start = text.indexOf(word)
    expect(d.start).toBe(start)
    expect(d.end).toBe(start + word.length)
    expect(d.ruleId).toBe(id)
    expect(d.fixKind).toBe('suggestion')
    expect(d.replacement).toBe('サーバ')
    expect(d.message).toContain('「サーバー」')
    expect(d.message).toContain('「サーバ」')
  })

  test('長音付きが多数派なら長音無しを報告する', () => {
    const text = 'ユーザーがログインし、ユーザー設定を変更し、ユーザが確認します。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0].start, diagnostics[0].end)).toBe('ユーザ')
    expect(diagnostics[0].replacement).toBe('ユーザー')
  })

  test('語の途中の長音でも揺れを検出する', () => {
    const text = 'コーヒーを飲み、コーヒーを頼み、コーヒを我慢します。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0].start, diagnostics[0].end)).toBe('コーヒ')
    expect(diagnostics[0].replacement).toBe('コーヒー')
  })

  test('複数の語幹の揺れを位置順に報告する', () => {
    const text = 'サーバとサーバー、ユーザとユーザー'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics.map((d) => text.slice(d.start, d.end))).toEqual(['サーバー', 'ユーザー'])
  })

  test('表記が統一されていれば報告しない', () => {
    expect(runSingleRule(id, 'サーバーとクライアントが通信します。', testConfig())).toEqual([])
  })

  test('語幹が異なる語は比較しない', () => {
    expect(runSingleRule(id, 'データベースとメーターを確認します。', testConfig())).toEqual([])
  })

  test('1回しか現れない語は報告しない', () => {
    expect(runSingleRule(id, 'サーバーだけです。', testConfig())).toEqual([])
  })

  test('中黒で区切られた語は別語として扱う', () => {
    expect(runSingleRule(id, 'サーバー・クライアント', testConfig())).toEqual([])
  })

  test('インラインコードは対象外', () => {
    expect(runSingleRule(id, '`サーバー`とサーバを使います。', testConfig())).toEqual([])
  })

  test('コードブロックは対象外', () => {
    const text = 'サーバーを確認します。\n```\nサーバ\n```\n'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('URLは対象外', () => {
    expect(runSingleRule(id, 'https://example.com/サーバー とサーバ', testConfig())).toEqual([])
  })

  test('サロゲートペアを含む文でもUTF-16オフセットが正しい', () => {
    const text = '🚀サーバーとサーバ'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0].start).toBe(text.indexOf('サーバー'))
    expect(diagnostics[0].end).toBe(text.indexOf('サーバー') + 'サーバー'.length)
  })

  test('プリセットで有効になっている', () => {
    for (const name of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(name)?.rules[id]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
