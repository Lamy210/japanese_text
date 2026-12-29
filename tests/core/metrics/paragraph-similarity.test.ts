import { describe, expect, test } from 'vitest'
import {
  computeParagraphSimilarity,
  MIN_CONTENT_WORDS,
  PARAGRAPH_SIMILARITY_HIGH_THRESHOLD,
  PARAGRAPH_SIMILARITY_LOW_THRESHOLD
} from '../../../src/core/metrics/paragraph-similarity'
import type { MorphToken } from '../../../src/core/nlp/types'

function token(
  surface: string,
  lemma: string,
  pos: MorphToken['pos'],
  regionId: string,
  offset: number,
  posDetails: string[] = []
): MorphToken {
  return {
    surface,
    lemma,
    reading: null,
    pos,
    posDetails,
    conjugationType: null,
    conjugationForm: null,
    isUnknown: false,
    startUtf16: offset,
    endUtf16: offset + surface.length,
    regionId,
    sentenceId: `${regionId}-s0`,
    originalFeatures: []
  }
}

describe('computeParagraphSimilarity', () => {
  test('空トークンでは空の結果を返す', () => {
    const result = computeParagraphSimilarity([])
    expect(result.pairs).toEqual([])
    expect(result.abruptCount).toBe(0)
    expect(result.repetitiveCount).toBe(0)
    expect(result.minAbruptJaccard).toBeNull()
    expect(result.maxRepetitiveJaccard).toBeNull()
  })

  test('1段落のみの場合はペアを作らない', () => {
    const tokens: MorphToken[] = [
      token('設計', '設計', 'noun', 'p1', 0),
      token('方針', '方針', 'noun', 'p1', 2),
      token('を', 'を', 'particle', 'p1', 4),
      token('確認', '確認', 'noun', 'p1', 5)
    ]
    const result = computeParagraphSimilarity(tokens)
    expect(result.pairs).toEqual([])
  })

  test('内容語が重複しない隣接段落は類似度が低い', () => {
    const tokens: MorphToken[] = [
      // 段落1: サーバー関連
      token('設計', '設計', 'noun', 'p1', 0),
      token('方針', '方針', 'noun', 'p1', 2),
      token('を', 'を', 'particle', 'p1', 4),
      token('確認', '確認', 'noun', 'p1', 5),
      token('する', 'する', 'verb', 'p1', 7),
      // 段落2: 完全に無関係の語
      token('料理', '料理', 'noun', 'p2', 10),
      token('材料', '材料', 'noun', 'p2', 12),
      token('を', 'を', 'particle', 'p2', 14),
      token('購入', '購入', 'noun', 'p2', 15),
      token('する', 'する', 'verb', 'p2', 17)
    ]
    const result = computeParagraphSimilarity(tokens)
    expect(result.pairs.length).toBe(1)
    // 「する」のみが共通。Jaccard = 1 / 7 ≈ 0.14
    expect(result.pairs[0]!.jaccard).toBeLessThan(0.3)
    expect(result.pairs[0]!.sharedLemmas).toEqual(['する'])
  })

  test('同じ語を繰り返す隣接段落は repetitive として検出する', () => {
    const shared = ['設計', '方針', '確認', '実装', '検証']
    const tokens: MorphToken[] = [
      ...shared.map((w, i) => token(w, w, 'noun', 'p1', i * 2)),
      ...shared.map((w, i) => token(w, w, 'noun', 'p2', 20 + i * 2))
    ]
    const result = computeParagraphSimilarity(tokens)
    expect(result.repetitiveCount).toBe(1)
    expect(result.pairs[0]!.level).toBe('repetitive')
    expect(result.pairs[0]!.jaccard).toBe(1)
    expect(result.maxRepetitiveJaccard).toBe(1)
  })

  test('内容語が MIN_CONTENT_WORDS 未満の段落は normal に分類される', () => {
    const tokens: MorphToken[] = [
      // 段落1: 内容語2個のみ（短い）
      token('設計', '設計', 'noun', 'p1', 0),
      token('方針', '方針', 'noun', 'p1', 2),
      // 段落2: 完全に異なる内容語多数
      token('料理', '料理', 'noun', 'p2', 10),
      token('材料', '材料', 'noun', 'p2', 12),
      token('購入', '購入', 'noun', 'p2', 14),
      token('準備', '準備', 'noun', 'p2', 16),
      token('完了', '完了', 'noun', 'p2', 18)
    ]
    const result = computeParagraphSimilarity(tokens)
    expect(result.pairs[0]!.level).toBe('normal')
    expect(result.abruptCount).toBe(0)
  })

  test('isUnknown のトークンは内容語から除外される', () => {
    const unknown1: MorphToken = { ...token('設計', '設計', 'noun', 'p1', 0), isUnknown: true }
    const unknown2: MorphToken = { ...token('料理', '料理', 'noun', 'p2', 10), isUnknown: true }
    const tokens: MorphToken[] = [
      unknown1,
      token('方針', '方針', 'noun', 'p1', 2),
      token('確認', '確認', 'noun', 'p1', 4),
      token('実装', '実装', 'noun', 'p1', 6),
      unknown2,
      token('材料', '材料', 'noun', 'p2', 12),
      token('購入', '購入', 'noun', 'p2', 14),
      token('準備', '準備', 'noun', 'p2', 16)
    ]
    const result = computeParagraphSimilarity(tokens)
    // 未知語除外後: p1 = [方針,確認,実装], p2 = [材料,購入,準備] → 共通0、Jaccard 0
    expect(result.pairs[0]!.jaccard).toBe(0)
    expect(result.pairs[0]!.level).toBe('abrupt')
  })

  test('1文字 lemma は内容語から除外される', () => {
    const tokens: MorphToken[] = [
      token('A', 'A', 'noun', 'p1', 0),
      token('設計', '設計', 'noun', 'p1', 1),
      token('方針', '方針', 'noun', 'p1', 3),
      token('B', 'B', 'noun', 'p2', 5),
      token('料理', '料理', 'noun', 'p2', 6),
      token('材料', '材料', 'noun', 'p2', 8)
    ]
    const result = computeParagraphSimilarity(tokens)
    // 1文字除外後: p1=[設計,方針], p2=[料理,材料] → どちらも MIN 未満で normal
    expect(result.pairs[0]!.level).toBe('normal')
  })

  test('非自立・代名詞・接尾は内容語から除外される', () => {
    const tokens: MorphToken[] = [
      token('これ', 'これ', 'noun', 'p1', 0, ['代名詞']),
      token('する', 'する', 'verb', 'p1', 2, ['非自立']),
      token('設計', '設計', 'noun', 'p1', 4),
      token('者', '者', 'noun', 'p1', 6, ['接尾']),
      token('方針', '方針', 'noun', 'p1', 7),
      token('確認', '確認', 'noun', 'p1', 9),
      // p2: 同じく代名詞等と異なる内容語
      token('あれ', 'あれ', 'noun', 'p2', 12, ['代名詞']),
      token('料理', '料理', 'noun', 'p2', 14),
      token('材料', '材料', 'noun', 'p2', 16),
      token('購入', '購入', 'noun', 'p2', 18)
    ]
    const result = computeParagraphSimilarity(tokens)
    // p1 内容語 = [設計,方針,確認], p2 = [料理,材料,購入] → 共通0
    expect(result.pairs[0]!.sharedLemmas).toEqual([])
    expect(result.pairs[0]!.jaccard).toBe(0)
  })

  test('閾値定数が整合している', () => {
    expect(PARAGRAPH_SIMILARITY_LOW_THRESHOLD).toBeGreaterThan(0)
    expect(PARAGRAPH_SIMILARITY_HIGH_THRESHOLD).toBeLessThan(1)
    expect(PARAGRAPH_SIMILARITY_LOW_THRESHOLD).toBeLessThan(
      PARAGRAPH_SIMILARITY_HIGH_THRESHOLD
    )
    expect(MIN_CONTENT_WORDS).toBeGreaterThanOrEqual(2)
  })

  test('3段落以上でも隣接ペアのみを計算する', () => {
    const tokens: MorphToken[] = [
      token('設計', '設計', 'noun', 'p1', 0),
      token('方針', '方針', 'noun', 'p1', 2),
      token('確認', '確認', 'noun', 'p1', 4),
      // p2: p1 と完全に同じ → repetitive
      token('設計', '設計', 'noun', 'p2', 10),
      token('方針', '方針', 'noun', 'p2', 12),
      token('確認', '確認', 'noun', 'p2', 14),
      // p3: 完全に異なる → abrupt
      token('料理', '料理', 'noun', 'p3', 20),
      token('材料', '材料', 'noun', 'p3', 22),
      token('購入', '購入', 'noun', 'p3', 24)
    ]
    const result = computeParagraphSimilarity(tokens)
    expect(result.pairs.length).toBe(2)
    expect(result.pairs[0]!.level).toBe('repetitive')
    expect(result.pairs[1]!.level).toBe('abrupt')
    expect(result.repetitiveCount).toBe(1)
    expect(result.abruptCount).toBe(1)
  })
})
