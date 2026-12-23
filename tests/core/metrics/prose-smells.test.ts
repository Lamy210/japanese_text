/**
 * Prose Smell集計のテスト
 *
 * countProseSmells の集計・無視・並び順・入力非破壊を検証する。
 */
import { describe, expect, it } from 'vitest'
import { countProseSmells } from '../../../src/core/metrics/prose-smells'

describe('countProseSmells', () => {
  it('空の入力は空の結果を返す', () => {
    expect(countProseSmells([])).toEqual([])
  })

  it('マッピングのないルールIDは無視する', () => {
    // typography や grammar 系は Smell に分類されない
    const result = countProseSmells(['typography/brackets', 'wording/ra-nuki', 'unknown/rule'])
    expect(result).toEqual([])
  })

  it('同じSmellに属する複数ルールをまとめて数える', () => {
    const result = countProseSmells([
      'style/sentence-length',
      'style/sentence-split',
      'wording/redundancy',
    ])
    expect(result).toEqual([
      { smell: 'long-sentence', count: 2 },
      { smell: 'redundant-expression', count: 1 },
    ])
  })

  it('件数の多い順、同数はSmell IDの昇順に並べる', () => {
    const result = countProseSmells([
      'style/mixed-tone',
      'wording/terminology',
      'wording/redundancy',
      'style/weak-specification',
    ])
    expect(result.map((r) => r.smell)).toEqual([
      'mixed-terminology',
      'mixed-tone',
      'redundant-expression',
      'weak-specification',
    ])
    for (const entry of result) expect(entry.count).toBe(1)
  })

  it('入力配列を変更しない', () => {
    // freeze した配列を渡して、破壊的な変更がないことを保証する
    const input = Object.freeze(['style/sentence-length', 'wording/redundancy'])
    const result = countProseSmells(input)
    expect(input).toEqual(['style/sentence-length', 'wording/redundancy'])
    expect(result).toHaveLength(2)
  })
})
