import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'

const id = 'style/duplicate-sentence'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/duplicate-sentence', () => {
  test('同じ文の2回目を報告する', () => {
    const text = '本日の会議は中止となりました。\n本日の会議は中止となりました。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('本日の会議は中止となりました。')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('同じ文が繰り返されています')
    expect(d.fixKind).toBe('suggestion')
    expect(d.replacement).toBe('')
  })

  test('Safe Fix としては収集されない', () => {
    const text = 'この設定は変更できません。この設定は変更できません。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('離れた段落の重複も報告する', () => {
    const text = '最初の文章は少し長めです。\n\n関係のない別の文が入ります。\n\n最初の文章は少し長めです。'
    expect(run(text)).toHaveLength(1)
  })

  test('短い文の繰り返しは報告しない', () => {
    expect(run('了解です。了解です。')).toEqual([])
  })

  test('重複しない正常な文章は報告しない', () => {
    expect(run('テーブルを設定しました。次に認証を確認します。')).toEqual([])
  })

  test('3回繰り返すと2回目と3回目を報告する', () => {
    const sentence = 'この手順は必ず実施してください。'
    expect(run(`${sentence}${sentence}${sentence}`)).toHaveLength(2)
  })

  test('コードブロック内の文は重複とみなさない', () => {
    const text = '本日は休業いたします。\n```\n本日は休業いたします。\n```\n'
    expect(run(text)).toEqual([])
  })

  test('見出しや箇条書きの重複は対象外', () => {
    expect(run('# 本日の予定についてのお知らせ\n# 本日の予定についてのお知らせ\n')).toEqual([])
    expect(run('- 本日の予定についてのお知らせ\n- 本日の予定についてのお知らせ\n')).toEqual([])
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const sentence = '🚀本日の会議は中止となりました。'
    const text = `${sentence}\n${sentence}`
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.lastIndexOf('🚀本日の会議は中止となりました。'))
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })

  test('直前に接続詞がある重複文は診断のみ（fixKind: none）', () => {
    const text = '本日の会議は中止となりました。また、本日の会議は中止となりました。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.fixKind).toBe('none')
    expect(diagnostics[0]!.replacement).toBeUndefined()
  })

  test('直後に指示語で始まる文がある重複文は診断のみ（fixKind: none）', () => {
    const text = '本日の会議は中止となりました。本日の会議は中止となりました。この件は担当者にも共有済みです。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.fixKind).toBe('none')
    expect(diagnostics[0]!.replacement).toBeUndefined()
  })

  test('接続詞も指示語もない重複文は suggestion のまま', () => {
    const text = 'サーバーを再起動してください。サーバーを再起動してください。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.fixKind).toBe('suggestion')
    expect(diagnostics[0]!.replacement).toBe('')
  })

  test('類似文を検出して info 診断を出す（fixKind: none）', () => {
    const text = '本日の会議は中止となりました。本日の会議は延期となりました。'
    const diagnostics = run(text)
    const similar = diagnostics.filter(d => d.message.includes('類似する文'))
    expect(similar).toHaveLength(1)
    expect(similar[0]!.fixKind).toBe('none')
    expect(similar[0]!.message).toMatch(/\d+%/)
  })

  test('類似度が閾値未満の文は報告しない', () => {
    const text = '本日の会議は中止となりました。明日のランチはカレーです。'
    const diagnostics = run(text)
    const similar = diagnostics.filter(d => d.message.includes('類似する文'))
    expect(similar).toEqual([])
  })

  test('完全一致の文は類似文ではなく重複文として報告される', () => {
    const text = '本日の会議は中止となりました。本日の会議は中止となりました。'
    const diagnostics = run(text)
    const similar = diagnostics.filter(d => d.message.includes('類似する文'))
    const duplicate = diagnostics.filter(d => d.message.includes('同じ文が繰り返されています'))
    expect(similar).toEqual([])
    expect(duplicate).toHaveLength(1)
  })

  test('離れた文の類似は報告しない（隣接ウィンドウ外）', () => {
    const text = '本日の会議は中止となりました。関係ない文が一つ入ります。もう一つ関係ない文です。本日の会議は延期となりました。'
    const diagnostics = run(text)
    const similar = diagnostics.filter(d => d.message.includes('類似する文'))
    expect(similar).toEqual([])
  })
})
