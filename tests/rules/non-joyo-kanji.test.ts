/**
 * 常用漢字データと style/non-joyo-kanji のテスト
 *
 * データの健全性 (2,136字・一意・1文字要素) と、ルールの検出・重複排除・
 * マスク・サロゲートペア・プリセット適用を検証する。
 */

import { describe, expect, test } from 'vitest'
import { JOYO_KANJI, isJoyoKanji } from '../../src/core/dictionary/joyo-kanji'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const ruleId = 'style/non-joyo-kanji'
const config = testConfig()

function run(text: string) {
  return runSingleRule(ruleId, text, config)
}

describe('常用漢字データ', () => {
  test('2,136字で重複がなく、すべて1文字', () => {
    expect(JOYO_KANJI.size).toBe(2136)
    for (const char of JOYO_KANJI) {
      expect([...char]).toHaveLength(1)
    }
  })

  test('常用漢字と表外字を区別する', () => {
    expect(isJoyoKanji('日')).toBe(true)
    expect(isJoyoKanji('本')).toBe(true)
    expect(isJoyoKanji('丂')).toBe(false)
    expect(isJoyoKanji('髙')).toBe(false)
    expect(isJoyoKanji('あ')).toBe(false)
  })
})

describe('style/non-joyo-kanji', () => {
  test('常用漢字外の漢字を報告する (自動修正なし)', () => {
    const text = '髙橋さんの繋がりを確認。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    const [takabashi, tsunagari] = diagnostics
    expect(text.slice(takabashi!.start, takabashi!.end)).toBe('髙')
    expect(takabashi!.start).toBe(0)
    expect(takabashi!.message).toContain('常用漢字表にない漢字')
    expect(takabashi!.fixKind).toBe('none')
    expect(takabashi!.replacement).toBeUndefined()
    expect(text.slice(tsunagari!.start, tsunagari!.end)).toBe('繋')
  })

  test('同じ漢字は最初の出現位置に1件だけまとめる', () => {
    const text = '繋がりと繋がり'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(0)
    expect(diagnostics[0]!.message).toContain('文書内 2 回')
  })

  test('複数の表外字は出現順に並ぶ', () => {
    const text = '繋の髙'
    const diagnostics = run(text)
    expect(diagnostics.map((d) => d.start)).toEqual([0, 2])
  })

  test('常用漢字・かな・英数字・絵文字だけの文書は報告しない', () => {
    expect(run('これは日本語の文章です。ABC 123。')).toEqual([])
  })

  test('インラインコード内は対象外', () => {
    expect(run('関数 `髙橋()` を使います。')).toEqual([])
  })

  test('コードブロック内は対象外', () => {
    expect(run('```\nconst 髙 = 1\n```\n')).toEqual([])
  })

  test('URL 内は対象外', () => {
    expect(run('詳細: https://example.com/髙橋')).toEqual([])
  })

  test('サロゲートペアの後でも UTF-16 オフセットが正しい', () => {
    const text = '🚀髙橋'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(2)
    expect(diagnostics[0]!.end).toBe(3)
  })

  test.each(['general', 'technical', 'strict'] as const)(
    '%s プリセットでは info で有効',
    (name) => {
      expect(getPreset(name)?.rules[ruleId]).toMatchObject({ enabled: true, severity: 'info' })
    }
  )

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[ruleId]).toBeUndefined()
  })
})
