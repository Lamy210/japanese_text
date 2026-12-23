import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const ruleId = 'style/missing-terminal-period'
const config = testConfig()

function run(text: string) {
  return runSingleRule(ruleId, text, config)
}

describe('style/missing-terminal-period', () => {
  test('段落末尾の句点不足を検出する', () => {
    const text = '本機能の設定方法について説明します'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const [d] = diagnostics
    expect(d!.ruleId).toBe(ruleId)
    expect(d!.start).toBe(0)
    expect(d!.end).toBe(text.length)
    expect(d!.message).toContain('句点')
    expect(d!.fixKind).toBe('suggestion')
    expect(d!.replacement).toBe(`${text}。`)
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('行頭・行末の空白を除いた範囲を置換対象にする', () => {
    const text = '  本機能の設定方法について説明します  '
    const [d] = run(text)
    expect(d!.start).toBe(2)
    expect(d!.end).toBe(2 + '本機能の設定方法について説明します'.length)
    expect(d!.replacement).toBe('本機能の設定方法について説明します。')
  })

  test('複数の段落をそれぞれ検出する', () => {
    const text = '本機能の設定方法について説明します\n\nデータの取得手順について説明します'
    const diagnostics = run(text)
    expect(diagnostics.map((d) => d.start)).toEqual([0, text.indexOf('データ')])
  })

  test('段落の途中の行は対象外', () => {
    expect(run('本機能の設定方法について\n説明します。')).toEqual([])
  })

  test('段落の最終行だけを対象にする', () => {
    const text = '説明します。\n詳細はこちらの資料を参照'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('詳細'))
  })

  test.each([
    '本日の会議について説明します。',
    '本日の会議について説明します！',
    '本日の会議について説明します？',
    '本日の会議について説明します…',
    '本日の会議について説明します、',
    '「本日の会議について説明します」',
    '（本日の会議について説明します）',
    '本日の会議について説明します:'
  ])('文末が句読点や括弧なら検出しない: %s', (text) => {
    expect(run(text)).toEqual([])
  })

  test.each([
    '# 見出しの説明について',
    '- リスト項目の説明について',
    '1. 番号付きの説明について',
    '> 引用文の説明について',
    '| 表のセルについて説明します',
    '<div class="note">説明します',
    '---'
  ])('構造的な行は対象外: %s', (text) => {
    expect(run(text)).toEqual([])
  })

  test('コードブロックは対象外', () => {
    expect(run('```\nconst message = "設定について説明します"\n```')).toEqual([])
  })

  test.each([
    '設定',
    '了解です',
    '東京都新宿区西新宿二丁目',
    'This is a sentence without a period'
  ])('散文とみなさない: %s', (text) => {
    expect(run(text)).toEqual([])
  })

  test('マスクされたコード・URLで終わる行は対象外', () => {
    expect(run('詳しくは https://example.com/settings')).toEqual([])
  })

  test('サロゲートペアを含んでもUTF-16オフセットを保つ', () => {
    const text = '🚀データの取得方法について説明します'
    const [d] = run(text)
    expect(d!.start).toBe(0)
    expect(d!.end).toBe(text.length)
    expect(d!.replacement).toBe(`${text}。`)
  })

  test('CRLFの改行を置換範囲に含めない', () => {
    const text = '本機能の設定方法について説明します\r\n\r\n次の段落です。'
    const [d] = run(text)
    expect(d!.end).toBe(text.indexOf('\r'))
  })

  test('プリセットで有効化されている', () => {
    for (const name of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(name)?.rules[ruleId]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[ruleId]).toBeUndefined()
  })
})
