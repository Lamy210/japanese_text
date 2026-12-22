import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/repeated-sentence-ending'

const fourSame = '設定ファイルを確認しました。不要な値を修正しました。テストを実行しました。すべての作業が完了しました。'

describe('style/repeated-sentence-ending: 文末表現の連続', () => {
  test('同じ文末が上限を超えて連続すると指摘する', () => {
    const diagnostics = runSingleRule(id, fourSame, testConfig())
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(fourSame.slice(d.start, d.end)).toBe('しました')
    // 上限を超えた4文目の文末を指す
    expect(d.start).toBe(fourSame.lastIndexOf('しました'))
    expect(d.message).toContain('4文連続')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('上限ちょうどでは指摘しない', () => {
    const threeSame = '設定ファイルを確認しました。不要な値を修正しました。テストを実行しました。'
    expect(runSingleRule(id, threeSame, testConfig())).toEqual([])
  })

  test('「です」「ます」だけの連続は対象外', () => {
    const polite = 'これは一行目の文章です。これは二行目の文章です。これは三行目の文章です。これは四行目の文章です。'
    expect(runSingleRule(id, polite, testConfig())).toEqual([])
  })

  test('「しています」のような長い文末の連続も検出する', () => {
    const text = 'この機能は動作しています。あの機能も動作しています。別の機能も動作しています。すべての機能が動作しています。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('しています')
  })

  test('文末が交互に変わる場合は指摘しない', () => {
    const text = '設定ファイルを確認しました。不要な値はありません。テストを実行しました。問題はありませんでした。'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('見出しや空行で連続を区切る', () => {
    const text = '設定ファイルを確認しました。不要な値を修正しました。\n# 見出し\nテストを実行しました。すべての作業が完了しました。'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('max オプションで上限を変更できる', () => {
    const threeSame = '設定ファイルを確認しました。不要な値を修正しました。テストを実行しました。'
    const config = testConfig()
    config.rules[id] = { enabled: true, severity: 'info', options: { max: 2 } }
    const diagnostics = runSingleRule(id, threeSame, config)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]?.message).toContain('3文連続')
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = `🚀${fourSame}`
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.lastIndexOf('しました'))
  })

  test('同じ入力に対して決定的な結果を返す', () => {
    expect(runSingleRule(id, fourSame, testConfig())).toEqual(runSingleRule(id, fourSame, testConfig()))
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]?.enabled).toBe(true)
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
