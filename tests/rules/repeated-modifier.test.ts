import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'

const RULE_ID = 'wording/repeated-modifier'

describe(RULE_ID, () => {
  const run = (text: string) => runSingleRule(RULE_ID, text, testConfig())

  // 同一強調語の隣接重複
  test.each([
    ['非常に非常に', '非常に'],
    ['とてもとても', 'とても'],
    ['かなりかなり', 'かなり'],
    ['大変大変', '大変']
  ])('同一強調語の重複を検出する: %s', async (text, keyword) => {
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain(keyword)
    expect(diagnostics[0].fixKind).toBe('none')
  })

  // 異種強調語の重ね掛け
  test.each([
    ['非常にとても', '非常に', 'とても'],
    ['さらにまた', 'さらに', 'また'],
    ['もっとさらに', 'もっと', 'さらに']
  ])('異種強調語の重複を検出する: %s', async (text, word1, word2) => {
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain(word1)
    expect(diagnostics[0].message).toContain(word2)
    expect(diagnostics[0].fixKind).toBe('none')
  })

  // 検出しないケース
  test.each([
    '非常に大きい',
    'とても大切だ',
    'さらに追加する',
    'また明日'
  ])('単独使用は検出しない: %s', async (text) => {
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })

  // コードブロック内は除外
  test('コードブロック内は除外する', async () => {
    const text = '```\n非常に非常に\n```'
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })
})
