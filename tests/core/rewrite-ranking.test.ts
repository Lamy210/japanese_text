import { describe, expect, test } from 'vitest'
import { evaluateRewriteCandidate } from '../../src/core/rewrite/evaluate'
import { rankRewriteCandidates } from '../../src/core/rewrite/ranking'

describe('rankRewriteCandidates', () => {
  test('評価スコア降順に並べ、同点は元の候補順を保つ', () => {
    const ranked = rankRewriteCandidates('元の文です', ['候補Aです', '候補Bです', '候補Cです'])
    expect(ranked.map((entry) => entry.candidate)).toEqual(['候補Aです', '候補Bです', '候補Cです'])
    expect(ranked.map((entry) => entry.index)).toEqual([0, 1, 2])
    expect(ranked.every((entry) => entry.evaluation.score === 100)).toBe(true)
  })

  test('保護要素を失う候補や文体が変わる候補を後ろへ回す', () => {
    const ranked = rankRewriteCandidates('10件のエラーを確認します', [
      'エラーを確認します',
      '10件のエラーを確認する',
      '10件のエラーを確認します'
    ])
    expect(ranked[0]?.index).toBe(2)
    expect(ranked[1]?.index).toBe(1)
    expect(ranked[1]?.evaluation.status).toBe('warn')
    expect(ranked[2]?.index).toBe(0)
    expect(ranked[2]?.evaluation.status).toBe('reject')
  })

  test('ルールIDを評価理由に渡す', () => {
    const ranked = rankRewriteCandidates('同じ文です。', ['', '同じ文です。'], {
      ruleId: 'style/duplicate-sentence'
    })
    expect(ranked[0]?.candidate).toBe('同じ文です。')
    expect(ranked[1]?.evaluation.reasons[0]).toContain('重複した文の削除候補')
  })

  test('空の候補列では空配列を返す', () => {
    expect(rankRewriteCandidates('元の文', [])).toEqual([])
  })

  test('元の候補配列を変更しない', () => {
    const candidates = Object.freeze(['候補A', '候補B'])
    const ranked = rankRewriteCandidates('元の文', candidates)
    expect(ranked).toHaveLength(2)
    expect(candidates).toEqual(['候補A', '候補B'])
  })

  test('単一候補の評価は evaluateRewriteCandidate と一致する', () => {
    const original = '10件のエラーを確認します'
    const candidate = 'エラーを確認します'
    const ranked = rankRewriteCandidates(original, [candidate])
    expect(ranked[0]?.evaluation).toEqual(evaluateRewriteCandidate(original, candidate))
  })
})
