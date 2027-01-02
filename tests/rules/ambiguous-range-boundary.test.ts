import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'

const RULE_ID = 'style/ambiguous-range-boundary'

describe(RULE_ID, () => {
  const run = (text: string) => runSingleRule(RULE_ID, text, testConfig())

  // 近似表現の検出
  test.each([
    ['30前後', '前後'],
    ['10くらい', 'くらい'],
    ['50程度', '程度'],
    ['100ほど', 'ほど']
  ])('近似表現を検出する: %s', async (text, keyword) => {
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain(keyword)
    expect(diagnostics[0].fixKind).toBe('none')
  })

  // 最大/最小の検出
  test.each([
    ['最大100', '最大'],
    ['最小5', '最小']
  ])('上限/下限を検出する: %s', async (text, keyword) => {
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain(keyword)
    expect(diagnostics[0].fixKind).toBe('none')
  })

  // 「以上/以下/超/未満」は対象外（技術文書で頻出かつ単位が自明な場合が多いため）
  test.each([
    '10以上',
    '100以下',
    '5超',
    '20未満'
  ])('以上/以下/超/未満は検出しない: %s', async (text) => {
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })

  test('コードブロック内は除外される', async () => {
    const diagnostics = await run('```\n30前後\n```')
    expect(diagnostics).toHaveLength(0)
  })

  test('インラインコード内は除外される', async () => {
    const diagnostics = await run('`30前後`の設定')
    expect(diagnostics).toHaveLength(0)
  })

  test('複数の曖昧表現を検出する', async () => {
    const diagnostics = await run('30前後から50程度まで')
    expect(diagnostics.length).toBe(2)
  })

  test('全角数字も検出する', async () => {
    const diagnostics = await run('３０前後')
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
  })
})
