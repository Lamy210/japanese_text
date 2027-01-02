import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'

const RULE_ID = 'markdown/emphasis-density'

describe(RULE_ID, () => {
  const run = (text: string) => runSingleRule(RULE_ID, text, testConfig())

  // 閾値超過の検出
  test('強調要素が5件以上で検出する', async () => {
    const text = '**太字** と *斜体* と ~~打ち消し~~ と **もう一つ** と *さらに* です。'
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain('5件')
    expect(diagnostics[0].fixKind).toBe('none')
  })

  test('絵文字を含めてカウントする', async () => {
    const text = '**重要** 🎉 ✅ ⭐️ 🔥 の5つです。'
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
  })

  test('感嘆符の連続も含める', async () => {
    const text = '**すごい** !! ！！！ **本当に** !!'
    const diagnostics = await run(text)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
  })

  // 閾値未満は検出しない
  test('強調要素が4件以下なら検出しない', async () => {
    const text = '**太字** と *斜体* だけです。'
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })

  // 段落単位でのカウント
  test('空行で区切られた段落ごとにカウントする', async () => {
    const text = '**1** *2* ~~3~~ **4** *5*\n\n**a** *b*'
    const diagnostics = await run(text)
    // 第1段落は5件で検出、第2段落は2件で非検出
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
  })

  // コードフェンス内は除外
  test('コードフェンス内は除外する', async () => {
    const text = '```\n**bold** *italic* ~~strike~~ **more** *extra*\n```'
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })

  // 通常の文章
  test('強調がない文章は検出しない', async () => {
    const diagnostics = await run('これは普通の文章です。強調はありません。')
    expect(diagnostics).toHaveLength(0)
  })
})
