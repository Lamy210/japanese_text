import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/nested-clause'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/nested-clause', () => {
  test('節マーカーが3つ以上重なる文を報告する', () => {
    const text = '条件が変わった場合には、設定を見直したときに再起動が必要なので確認してください。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('3個')
    expect(d.message).toContain('文を分けると')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('節マーカーが2つまでの文は報告しない', () => {
    expect(run('条件が変わった場合は、再起動が必要なので確認してください。')).toEqual([])
  })

  test('マーカーが4つある文も数えて報告する', () => {
    const text = '確認したけれど問題があった場合には、設定を見直したときに再起動が必要なので対応してください。'
    const [d] = run(text)
    expect(d!.message).toContain('4個')
  })

  test('複数の対象文を位置順に報告する', () => {
    const text =
      '場合によって確認したときに必要なので対応します。\n\n通常の文です。\n\n問題があった場合には、判断したときに確認したので報告します。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('通常の日本語の文は報告しない', () => {
    expect(run('会議は明日の午後3時から始まります。資料を準備してください。')).toEqual([])
  })

  test('インラインコード内のマーカーは数えない', () => {
    expect(run('`場合ときので` は例です。')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\n場合には、見直したときに必要なので\n```\n本文です。')).toEqual([])
  })

  test('サロゲートペアがあってもUTF-16オフセットがずれない', () => {
    const sentence = '場合には、見直したときに必要なので確認してください。'
    const text = `一文目です。🚀${sentence}`
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('🚀'))
  })

  test.each(['general', 'technical', 'strict'] as const)(
    'プリセット %s で有効',
    (name) => {
      expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
    }
  )

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
