import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/particle-no-chain'

describe('style/particle-no-chain: 「の」の連鎖', () => {
  test('同じまとまりに「の」が上限を超えて現れると指摘する', () => {
    const text = '機能の設定の変更の手順の説明を確認してください。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(text.indexOf('の'))
    expect(d.end).toBe(text.lastIndexOf('の') + 1)
    expect(d.message).toContain('4回')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('「この」「その」「あの」「どの」の「の」は数えない', () => {
    const text = 'この機能の設定の変更の手順の説明を確認してください。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]?.message).toContain('4回')
  })

  test('上限ちょうどでは指摘しない', () => {
    const text = '設定の変更の手順の説明を確認してください。'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('max オプションで上限を変更できる', () => {
    const text = '設定の変更の手順の説明を確認してください。'
    const config = testConfig()
    config.rules[id] = { enabled: true, severity: 'info', options: { max: 2 } }
    const diagnostics = runSingleRule(id, text, config)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]?.message).toContain('3回')
  })

  test('句読点で区切られた複数のまとまりをそれぞれ判定し、開始位置順に返す', () => {
    const text = 'データの取得の方法の変更の説明を読みます。設定の項目の名前の一覧の確認も行います。'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(diagnostics[0]!.message).toContain('4回')
    expect(diagnostics[1]!.message).toContain('4回')
  })

  test('句点をまたぐ「の」は合算しない', () => {
    const text = 'この機能の設定を確認します。変更の手順の説明も読みます。'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('通常の日本語の文は指摘しない', () => {
    const text = '私は昨日の会議の資料を読んで、今日の予定の確認をしました。'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('括弧や表の区切りでまとまりを区切る', () => {
    const text = '「データの取得」と「方法の変更」\n| データの取得の方法 | 設定の変更の手順 |'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    const text = '```ts\nconst x = "データの取得の方法の変更の説明"\n```\n'
    expect(runSingleRule(id, text, testConfig())).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '🚀データの取得の方法の変更の説明'
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('の'))
    expect(diagnostics[0]!.end).toBe(text.lastIndexOf('の') + 1)
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]?.enabled).toBe(true)
      expect(getPreset(preset)?.rules[id]?.severity).toBe('info')
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
