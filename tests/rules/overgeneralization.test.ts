import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'

const RULE_ID = 'wording/overgeneralization'

describe(RULE_ID, () => {
  const run = (text: string) => runSingleRule(RULE_ID, text, testConfig())

  test.each([
    ['必ず守ってください', '必ず'],
    ['すべてのユーザーが対象です', 'すべて'],
    ['絶対に失敗しない', '絶対に'],
    ['誰でも使える', '誰でも'],
    ['常に最新の状態を保つ', '常に'],
    ['一切の妥協を許さない', '一切']
  ])('検出する: %s', async (text, keyword) => {
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain(keyword)
    expect(diagnostics[0].fixKind).toBe('none')
  })

  test('例外語が近傍にある場合は除外される: ただし', async () => {
    const diagnostics = await run('必ず実行してください。ただし、緊急時は除きます。')
    expect(diagnostics).toHaveLength(0)
  })

  test('例外語が近傍にある場合は除外される: 一部', async () => {
    const diagnostics = await run('一部のユーザーを除き、すべてが対象です。')
    expect(diagnostics).toHaveLength(0)
  })

  test('例外語が近傍にある場合は除外される: 場合による', async () => {
    const diagnostics = await run('常に有効ですが、設定により場合によります。')
    expect(diagnostics).toHaveLength(0)
  })

  test('コードブロック内は除外される', async () => {
    const diagnostics = await run('```\n必ずtrueを返す\n```')
    expect(diagnostics).toHaveLength(0)
  })

  test('インラインコード内は除外される', async () => {
    const diagnostics = await run('`必ず` と書かれている')
    expect(diagnostics).toHaveLength(0)
  })
})
