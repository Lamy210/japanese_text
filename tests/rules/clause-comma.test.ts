import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const id = 'style/clause-comma'
const check = (text: string) => runSingleRule(id, text, testConfig())

describe('style/clause-comma', () => {
  test.each([
    ['エラーが発生した場合ユーザーに通知する。', '場合'],
    ['設定が完了したら画面を更新する。', 'たら'],
    ['ボタンを押せば処理が始まる。', 'ば'],
    ['無効なら設定を見直す。', 'なら'],
    ['通信に失敗したので再試行する。', 'ので'],
    ['時間がないのに作業を続ける。', 'のに'],
    ['確認したけれど問題はない。', 'けれど'],
  ])('%s → 「%s」の直後に提案', (text, marker) => {
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe(marker)
    expect(d.ruleId).toBe(id)
    expect(d.fixKind).toBe('suggestion')
    expect(d.replacement).toBe(`${marker}、`)
    expect(d.message).toContain('読点')
  })

  test('Safe Fix としては提供されない', () => {
    const diagnostics = check('エラーが発生した場合ユーザーに通知する。')
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('複数の節が出現順に報告される', () => {
    const text = '設定が完了したら画面を更新し、失敗した場合エラーを表示する。'
    const diagnostics = check(text)
    expect(diagnostics.map((d) => text.slice(d.start, d.end))).toEqual(['たら', '場合'])
  })

  describe('対象外', () => {
    test.each([
      'エラーが発生した場合、ユーザーに通知する。',
      '場合によっては再起動が必要です。',
      '場合の処理を確認する。',
      '場合分けを整理する。',
      '時間エラーが発生した。',
      '設定ならびに環境を確認する。',
      '確認したのである。',
      'しなければならない。',
      'The build failed, so retry it.',
    ])('%s', (text) => {
      expect(check(text)).toEqual([])
    })
  })

  test('引用・括弧の内部は対象外', () => {
    expect(check('「場合ユーザー」という表現は誤り。')).toEqual([])
    expect(check('（エラーなら再試行）と説明する。')).toEqual([])
  })

  test('見出し行は対象外', () => {
    expect(check('# 場合ユーザーの通知')).toEqual([])
  })

  test('インラインコード・コードブロック・URL は対象外', () => {
    expect(check('`場合ユーザー` はコード')).toEqual([])
    expect(check('```\n場合ユーザー\n```')).toEqual([])
    expect(check('https://example.com/場合ユーザー')).toEqual([])
  })

  test('サロゲートペアの前でも UTF-16 オフセットが正しい', () => {
    const text = '🚀エラーが発生した場合ユーザーに通知する。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(text.indexOf('場合'))
    expect(d.end).toBe(text.indexOf('場合') + '場合'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('%s プリセットで有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
