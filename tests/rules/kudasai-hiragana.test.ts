import { describe, expect, test } from 'vitest'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'
import { runSingleRule, testConfig } from '../helpers'

const id = 'wording/kudasai-hiragana'
const config = testConfig()

const run = (text: string) => runSingleRule(id, text, config)

describe('wording/kudasai-hiragana', () => {
  test('〜て下さい を 〜てください として報告する', () => {
    const text = '恐れ入りますが、設定を確認して下さい。'
    const result = run(text)
    expect(result).toHaveLength(1)
    const [diagnostic] = result
    expect(text.slice(diagnostic.start, diagnostic.end)).toBe('て下さい')
    expect(diagnostic.ruleId).toBe(id)
    expect(diagnostic.fixKind).toBe('safe')
    expect(diagnostic.replacement).toBe('てください')
    expect(diagnostic.message).toContain('てください')
  })

  test('Safe Fix として収集される', () => {
    const result = run('もう一度お試して下さい。')
    expect(collectSafeFixes(result)).toHaveLength(1)
    expect(collectSafeFixes(result)[0]?.replacement).toBe('てください')
  })

  test('〜ないで下さい も対象にする', () => {
    const text = '無理をしないで下さい。'
    const result = run(text)
    expect(result).toHaveLength(1)
    expect(text.slice(result[0]!.start, result[0]!.end)).toBe('ないで下さい')
    expect(result[0]!.replacement).toBe('ないでください')
  })

  test('敬語の下さいました も対象にする', () => {
    const result = run('ご丁寧に説明して下さいました。')
    expect(result).toHaveLength(1)
    expect(result[0]!.replacement).toBe('てください')
  })

  test('複数の該当箇所を位置順に報告する', () => {
    const result = run('確認して下さい。それから保存しないで下さい。')
    expect(result).toHaveLength(2)
    expect(result[0]!.start).toBeLessThan(result[1]!.start)
  })

  test('物を請う本文動詞の下さいは対象外', () => {
    expect(run('お水を下さい。')).toEqual([])
  })

  test('で下さい (本文動詞) は対象外', () => {
    expect(run('恐れ入りますが、こちらで下さい。')).toEqual([])
  })

  test('既にひらがなの場合は対象外', () => {
    expect(run('設定を確認してください。')).toEqual([])
  })

  test('インラインコードは対象外', () => {
    expect(run('`確認して下さい`')).toEqual([])
  })

  test('コードブロックは対象外', () => {
    expect(run('```\n確認して下さい\n```')).toEqual([])
  })

  test('URL は対象外', () => {
    expect(run('https://example.com/確認して下さい')).toEqual([])
  })

  test('サロゲートペアを含む文でも UTF-16 オフセットが正しい', () => {
    const text = '🚀もう一度確認して下さい。'
    const result = run(text)
    expect(result).toHaveLength(1)
    const start = text.indexOf('て下さい')
    expect(result[0]!.start).toBe(start)
    expect(result[0]!.end).toBe(start + 'て下さい'.length)
  })

  test.each(['general', 'technical', 'strict'] as const)('%s プリセットで info 有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
  })

  test('minimal プリセットでは未適用', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
