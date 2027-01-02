import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'

const RULE_ID = 'markdown/long-heading'

describe(RULE_ID, () => {
  const run = (text: string) => runSingleRule(RULE_ID, text, testConfig())

  // 長すぎる見出しの検出
  test('40文字超の見出しを検出する', async () => {
    const heading = '# ' + 'あ'.repeat(41)
    const diagnostics = await run(heading)
    expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    expect(diagnostics[0].message).toContain('41文字')
    expect(diagnostics[0].message).toContain('推奨40文字以内')
    expect(diagnostics[0].fixKind).toBe('none')
  })

  test('インライン強調を除いた長さで判定する', async () => {
    // **強調** を除くと38文字 → 検出しない
    const heading = '# ' + '**強調**' + 'あ'.repeat(38)
    const diagnostics = await run(heading)
    expect(diagnostics).toHaveLength(0)
  })

  test('リンクテキストのみで判定する', async () => {
    // [リンク](url) → リンクテキスト「リンク」4文字のみカウント
    const heading = '# ' + '[リンク](https://example.com)' + 'あ'.repeat(36)
    const diagnostics = await run(heading)
    // 4 + 36 = 40 → 境界値
    expect(diagnostics).toHaveLength(0)
  })

  // 短い見出しは検出しない
  test('40文字以下の見出しは検出しない', async () => {
    const heading = '# ' + 'あ'.repeat(40)
    const diagnostics = await run(heading)
    expect(diagnostics).toHaveLength(0)
  })

  test('短い見出しは検出しない', async () => {
    const diagnostics = await run('## 概要')
    expect(diagnostics).toHaveLength(0)
  })

  // 各種見出しレベル
  test('h1〜h6すべてに対応する', async () => {
    const longText = 'あ'.repeat(41)
    for (let level = 1; level <= 6; level++) {
      const prefix = '#'.repeat(level)
      const diagnostics = await run(`${prefix} ${longText}`)
      expect(diagnostics.length).toBeGreaterThanOrEqual(1)
    }
  })

  // コードフェンス内の#は除外
  test('コードフェンス内の見出しは除外する', async () => {
    const text = '```\n# ' + 'あ'.repeat(50) + '\n```'
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })

  // 見出し以外の行
  test('見出しでない行は検出しない', async () => {
    const text = 'これはただの長い文章です。' + 'あ'.repeat(50)
    const diagnostics = await run(text)
    expect(diagnostics).toHaveLength(0)
  })
})
