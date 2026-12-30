import { describe, expect, test } from 'vitest'
import type { MorphToken } from '../../src/core/nlp/types'
import {
  findDemonstrativeReferenceCandidates,
  findDemonstrativeDensityCandidates
} from '../../src/core/nlp/demonstrative-provider'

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

describe('demonstrative-provider', () => {
  describe('CT-01: findDemonstrativeReferenceCandidates', () => {
    test('候補が複数の場合に検出する', () => {
      // 「設計方針を確認しました。その結果を記録します。」
      const tokens: MorphToken[] = [
        token('設計', '設計', 'noun', 'p1', 0, []),
        token('方針', '方針', 'noun', 'p1', 2, []),
        token('を', 'を', 'particle', 'p1', 4, []),
        token('確認', '確認', 'noun', 'p1', 5, []),
        token('し', 'する', 'verb', 'p1', 7, []),
        token('まし', 'ます', 'auxiliary', 'p1', 8, []),
        token('た', 'た', 'auxiliary', 'p1', 10, []),
        token('。', '。', 'symbol', 'p1', 11, []),
        token('その', 'その', 'noun', 'p1', 12, ['連体詞']),
        token('結果', '結果', 'noun', 'p1', 14, []),
        token('を', 'を', 'particle', 'p1', 16, []),
        token('記録', '記録', 'noun', 'p1', 17, []),
        token('し', 'する', 'verb', 'p1', 19, []),
        token('ます', 'ます', 'auxiliary', 'p1', 20, []),
        token('。', '。', 'symbol', 'p1', 22, [])
      ]

      const diagnostics = findDemonstrativeReferenceCandidates(tokens)
      expect(diagnostics).toHaveLength(1)
      expect(diagnostics[0].ruleId).toBe('wording/demonstrative-reference')
      expect(diagnostics[0].message).toContain('参照候補が複数')
      expect(diagnostics[0].severity).toBe('info')
    })

    test('候補が一意の場合は検出しない', () => {
      // 「方針を確認しました。その結果を記録します。」
      const tokens: MorphToken[] = [
        token('方針', '方針', 'noun', 'p1', 0, []),
        token('を', 'を', 'particle', 'p1', 2, []),
        token('確認', '確認', 'noun', 'p1', 3, []),
        token('し', 'する', 'verb', 'p1', 5, []),
        token('まし', 'ます', 'auxiliary', 'p1', 6, []),
        token('た', 'た', 'auxiliary', 'p1', 8, []),
        token('。', '。', 'symbol', 'p1', 9, []),
        token('その', 'その', 'noun', 'p1', 10, ['連体詞']),
        token('結果', '結果', 'noun', 'p1', 12, []),
        token('を', 'を', 'particle', 'p1', 14, []),
        token('記録', '記録', 'noun', 'p1', 15, []),
        token('し', 'する', 'verb', 'p1', 17, []),
        token('ます', 'ます', 'auxiliary', 'p1', 18, []),
        token('。', '。', 'symbol', 'p1', 20, [])
      ]

      const diagnostics = findDemonstrativeReferenceCandidates(tokens)
      expect(diagnostics).toHaveLength(0)
    })

    test('候補がない場合は検出しない', () => {
      // 「その結果を記録します。」
      const tokens: MorphToken[] = [
        token('その', 'その', 'noun', 'p1', 0, ['連体詞']),
        token('結果', '結果', 'noun', 'p1', 2, []),
        token('を', 'を', 'particle', 'p1', 4, []),
        token('記録', '記録', 'noun', 'p1', 5, []),
        token('し', 'する', 'verb', 'p1', 7, []),
        token('ます', 'ます', 'auxiliary', 'p1', 8, []),
        token('。', '。', 'symbol', 'p1', 10, [])
      ]

      const diagnostics = findDemonstrativeReferenceCandidates(tokens)
      expect(diagnostics).toHaveLength(0)
    })
  })

  describe('CT-03: findDemonstrativeDensityCandidates', () => {
    test('段落内に指示語が3個以上ある場合に検出する', () => {
      // 「この設計を確認しました。その結果を記録します。これにより改善が見込めます。」
      const tokens: MorphToken[] = [
        token('この', 'この', 'noun', 'p1', 0, ['連体詞']),
        token('設計', '設計', 'noun', 'p1', 2, []),
        token('を', 'を', 'particle', 'p1', 4, []),
        token('確認', '確認', 'noun', 'p1', 5, []),
        token('し', 'する', 'verb', 'p1', 7, []),
        token('まし', 'ます', 'auxiliary', 'p1', 8, []),
        token('た', 'た', 'auxiliary', 'p1', 10, []),
        token('。', '。', 'symbol', 'p1', 11, []),
        token('その', 'その', 'noun', 'p1', 12, ['連体詞']),
        token('結果', '結果', 'noun', 'p1', 14, []),
        token('を', 'を', 'particle', 'p1', 16, []),
        token('記録', '記録', 'noun', 'p1', 17, []),
        token('し', 'する', 'verb', 'p1', 19, []),
        token('ます', 'ます', 'auxiliary', 'p1', 20, []),
        token('。', '。', 'symbol', 'p1', 22, []),
        token('これ', 'これ', 'noun', 'p1', 23, ['代名詞']),
        token('に', 'に', 'particle', 'p1', 25, []),
        token('より', 'より', 'particle', 'p1', 26, []),
        token('改善', '改善', 'noun', 'p1', 28, []),
        token('が', 'が', 'particle', 'p1', 30, []),
        token('見込め', '見込める', 'verb', 'p1', 31, []),
        token('ます', 'ます', 'auxiliary', 'p1', 33, []),
        token('。', '。', 'symbol', 'p1', 35, [])
      ]

      const diagnostics = findDemonstrativeDensityCandidates(tokens)
      expect(diagnostics.length).toBeGreaterThanOrEqual(1)
      expect(diagnostics.some(d => d.ruleId === 'wording/demonstrative-density')).toBe(true)
      expect(diagnostics[0].message).toContain('指示語が3個')
    })

    test('複数系列 (ko/so/a) が共起する場合に検出する', () => {
      // 「この設計と、その方針と、あの手法を比較しました。」
      const tokens: MorphToken[] = [
        token('この', 'この', 'noun', 'p1', 0, ['連体詞']),
        token('設計', '設計', 'noun', 'p1', 2, []),
        token('と', 'と', 'particle', 'p1', 4, []),
        token('、', '、', 'symbol', 'p1', 5, []),
        token('その', 'その', 'noun', 'p1', 6, ['連体詞']),
        token('方針', '方針', 'noun', 'p1', 8, []),
        token('と', 'と', 'particle', 'p1', 10, []),
        token('、', '、', 'symbol', 'p1', 11, []),
        token('あの', 'あの', 'noun', 'p1', 12, ['連体詞']),
        token('手法', '手法', 'noun', 'p1', 14, []),
        token('を', 'を', 'particle', 'p1', 16, []),
        token('比較', '比較', 'noun', 'p1', 17, []),
        token('し', 'する', 'verb', 'p1', 19, []),
        token('まし', 'ます', 'auxiliary', 'p1', 20, []),
        token('た', 'た', 'auxiliary', 'p1', 22, []),
        token('。', '。', 'symbol', 'p1', 23, [])
      ]

      const diagnostics = findDemonstrativeDensityCandidates(tokens)
      expect(diagnostics.length).toBeGreaterThanOrEqual(1)
      expect(diagnostics.some(d => d.message.includes('複数の指示語系列'))).toBe(true)
    })

    test('指示語が少ない場合は検出しない', () => {
      // 「設計を確認しました。」
      const tokens: MorphToken[] = [
        token('設計', '設計', 'noun', 'p1', 0, []),
        token('を', 'を', 'particle', 'p1', 2, []),
        token('確認', '確認', 'noun', 'p1', 3, []),
        token('し', 'する', 'verb', 'p1', 5, []),
        token('まし', 'ます', 'auxiliary', 'p1', 6, []),
        token('た', 'た', 'auxiliary', 'p1', 8, []),
        token('。', '。', 'symbol', 'p1', 9, [])
      ]

      const diagnostics = findDemonstrativeDensityCandidates(tokens)
      expect(diagnostics).toHaveLength(0)
    })

    test('unknown トークンは指示語として扱わない', () => {
      const tokens: MorphToken[] = [
        { ...token('これ', 'これ', 'noun', 'p1', 0, ['代名詞']), isUnknown: true },
        { ...token('それ', 'それ', 'noun', 'p1', 2, ['代名詞']), isUnknown: true },
        { ...token('あれ', 'あれ', 'noun', 'p1', 4, ['代名詞']), isUnknown: true },
        token('を', 'を', 'particle', 'p1', 6, []),
        token('確認', '確認', 'noun', 'p1', 7, []),
        token('し', 'する', 'verb', 'p1', 9, []),
        token('まし', 'ます', 'auxiliary', 'p1', 10, []),
        token('た', 'た', 'auxiliary', 'p1', 12, []),
        token('。', '。', 'symbol', 'p1', 13, [])
      ]

      const diagnostics = findDemonstrativeDensityCandidates(tokens)
      expect(diagnostics).toHaveLength(0)
    })
  })
})
