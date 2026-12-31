import { describe, it, expect } from 'vitest'
import { rankRefactorCandidates } from '../../src/core/refactor/ranking'
import type { RefactorCandidate } from '../../src/core/refactor/types'

describe('rankRefactorCandidates', () => {
  it('reject 判定の候補を除外する', () => {
    const original = '30件のデータを削除する'
    const candidates = ['30件のデータを消去する', 'データを削除する'] // 後者は数値欠落で reject
    const result = rankRefactorCandidates(original, candidates)
    expect(result.every(e => e.decision !== 'reject')).toBe(true)
    // 数値を保持する候補のみが残る
    expect(result.length).toBe(1)
    expect(result[0]!.candidate.replacement).toBe('30件のデータを消去する')
  })

  it('warn は pass より下位に配置される', () => {
    const original = '確認を実施する必要があると思います'
    const candidates = [
      '確認する必要があると思います', // pass (単純な名詞化動詞)
      '確認を実施する必要がある'       // warn (推量「思います」が減少)
    ]
    const result = rankRefactorCandidates(original, candidates)
    expect(result.length).toBe(2)
    // pass が先頭
    expect(result[0]!.decision).toBe('pass')
    expect(result[1]!.decision).toBe('warn')
  })

  it('同一入力で決定的な順序を返す', () => {
    const original = '適切な対応を行う'
    const candidates = ['適切に対応する', '適切な対応をする']
    const first = rankRefactorCandidates(original, candidates)
    const second = rankRefactorCandidates(original, candidates)
    expect(first.map(e => e.candidate.replacement)).toEqual(
      second.map(e => e.candidate.replacement)
    )
  })

  it('意図フィルタがスコアに影響する', () => {
    const original = '事前にあらかじめ準備する'
    const meta: RefactorCandidate[] = [
      {
        generatorId: 'redundancy',
        ruleId: 'wording/redundancy',
        start: 0,
        end: original.length,
        original,
        replacement: '事前に準備する',
        intent: 'shorter',
        spanScope: 'phrase'
      },
      {
        generatorId: 'simple-ppdb',
        ruleId: 'wording/simple-ppdb',
        start: 0,
        end: original.length,
        original,
        replacement: '前もって準備する',
        intent: 'meaning-preserving',
        spanScope: 'phrase'
      }
    ]
    const shorterFirst = rankRefactorCandidates(
      original,
      meta.map(m => m.replacement),
      meta,
      { intentFilter: 'shorter' }
    )
    expect(shorterFirst[0]!.candidate.intent).toBe('shorter')

    const meaningFirst = rankRefactorCandidates(
      original,
      meta.map(m => m.replacement),
      meta,
      { intentFilter: 'meaning-preserving' }
    )
    expect(meaningFirst[0]!.candidate.intent).toBe('meaning-preserving')
  })

  it('alternatives の上限 (10件) を超えない', () => {
    const original = 'テスト用の文章です'
    const candidates = Array.from({ length: 15 }, (_, i) => `テスト用の文章${i}です`)
    const result = rankRefactorCandidates(original, candidates)
    expect(result.length).toBeLessThanOrEqual(10)
  })

  it('重複候補は減点されて下位になる', () => {
    const original = '確認を実施する'
    const candidates = ['確認する', '確認する', '確認を行う']
    const result = rankRefactorCandidates(original, candidates)
    // 重複する「確認する」の2つ目は下位
    const confirmEntries = result.filter(e => e.candidate.replacement === '確認する')
    if (confirmEntries.length === 2) {
      expect(confirmEntries[0]!.score).toBeGreaterThan(confirmEntries[1]!.score)
    }
  })
})
