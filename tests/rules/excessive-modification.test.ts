import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'

const RULE_ID = 'style/excessive-modification'

describe(RULE_ID, () => {
  const run = (text: string) => runSingleRule(RULE_ID, text, testConfig())

  // 閾値超過の検出
  test('修飾語が3回以上で検出する', async () => {
    const diagnostics = await run('非常にとてもかなり大きな問題がある。')
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain('3回')
    expect(diagnostics[0].fixKind).toBe('none')
  })

  test('異なる修飾語の組み合わせでも検出する', async () => {
    const diagnostics = await run('特に大幅に著しく改善された。')
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain('特に')
  })

  // 閾値未満は検出しない
  test('修飾語が2回以下なら検出しない', async () => {
    const diagnostics = await run('非常に大切な問題がある。')
    expect(diagnostics).toHaveLength(0)
  })

  test('修飾語が1回だけなら検出しない', async () => {
    const diagnostics = await run('とても良い結果だった。')
    expect(diagnostics).toHaveLength(0)
  })

  // Markdown構造行は除外
  test('見出し行は除外する', async () => {
    const diagnostics = await run('# 非常にとてもかなり重要な見出し')
    expect(diagnostics).toHaveLength(0)
  })

  test('リスト項目は除外する', async () => {
    const diagnostics = await run('- 非常にとてもかなり重要な項目')
    expect(diagnostics).toHaveLength(0)
  })

  // 引用・コードは除外
  test('コードブロック内は除外する', async () => {
    const text = '```\n非常にとてもかなり\n```'
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })

  // 複数文の場合
  test('文ごとにカウントする', async () => {
    const diagnostics = await run('非常に良い。とても素晴らしい。かなり優秀だ。')
    // 各文は1回ずつなので検出しない
    expect(diagnostics).toHaveLength(0)
  })

  test('一文に集中している場合のみ検出する', async () => {
    const diagnostics = await run('非常にとてもかなり良い結果だ。')
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
  })
})
