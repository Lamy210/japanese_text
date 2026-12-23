/**
 * 助詞の重複 Provider のユニットテスト
 *
 * 形態素トークン列から、同一文内で同じ助詞が隣接している箇所だけを
 * 検出することを検証する。
 */

import { describe, expect, test } from 'vitest'
import {
  findParticleRepetitionCandidates,
  PARTICLE_REPETITION_RULE_ID
} from '../../src/core/nlp/particle-repetition-provider'
import type { MorphToken } from '../../src/core/nlp/types'

function makeToken(
  overrides: Partial<MorphToken> & Pick<MorphToken, 'surface' | 'startUtf16' | 'endUtf16'>
): MorphToken {
  return Object.freeze({
    lemma: null,
    reading: null,
    pos: 'noun' as const,
    posDetails: Object.freeze([]),
    conjugationType: null,
    conjugationForm: null,
    isUnknown: false,
    regionId: 'test-region',
    sentenceId: 's1',
    originalFeatures: Object.freeze([]),
    ...overrides
  })
}

/**
 * text と [(surface, pos, overrides?)] から連続トークン列を作る。
 * surface の連結が text と一致することを検査し、オフセットのズレを防ぐ。
 */
function tokenize(
  text: string,
  specs: Array<[string, MorphToken['pos'], Partial<MorphToken>?]>
): MorphToken[] {
  let offset = 0
  const tokens = specs.map(([surface, pos, overrides]) => {
    if (text.slice(offset, offset + surface.length) !== surface) {
      throw new Error(`token ${surface} is not at offset ${offset}`)
    }
    const token = makeToken({
      surface,
      pos,
      startUtf16: offset,
      endUtf16: offset + surface.length,
      ...overrides
    })
    offset += surface.length
    return token
  })
  if (offset !== text.length) throw new Error(`tokens cover ${offset} of ${text.length} chars`)
  return tokens
}

const CASE: Partial<MorphToken> = { posDetails: Object.freeze(['格助詞']) }

describe('findParticleRepetitionCandidates', () => {
  test('同じ格助詞が隣接すると2個目を報告する', () => {
    const text = '資料をを確認する。'
    const tokens = tokenize(text, [
      ['資料', 'noun'],
      ['を', 'particle', CASE],
      ['を', 'particle', CASE],
      ['確認', 'verb'],
      ['する', 'verb'],
      ['。', 'symbol']
    ])
    const results = findParticleRepetitionCandidates(tokens)
    expect(results).toHaveLength(1)
    expect(results[0]!.start).toBe(text.indexOf('を', text.indexOf('を') + 1))
    expect(results[0]!.end).toBe(results[0]!.start + 1)
    expect(results[0]!.message).toContain('「を」')
    expect(results[0]!.fixKind).toBe('none')
    expect(results[0]!.replacement).toBeUndefined()
  })

  test.each(['の', 'が', 'に', 'で', 'と', 'へ'])('格助詞「%s」の隣接も報告する', (particle) => {
    const text = `機能${particle}${particle}説明`
    const tokens = tokenize(text, [
      ['機能', 'noun'],
      [particle, 'particle', CASE],
      [particle, 'particle', CASE],
      ['説明', 'noun']
    ])
    expect(findParticleRepetitionCandidates(tokens)).toHaveLength(1)
  })

  test('異なる助詞の連接 (には・では・との) は報告しない', () => {
    const text = '東京には行く。'
    const tokens = tokenize(text, [
      ['東京', 'noun'],
      ['に', 'particle', CASE],
      ['は', 'particle', { posDetails: Object.freeze(['係助詞']) }],
      ['行く', 'verb'],
      ['。', 'symbol']
    ])
    expect(findParticleRepetitionCandidates(tokens)).toEqual([])
  })

  test('係助詞の反復 (はは・もも) は対象外', () => {
    const text = 'これはは問題だ。'
    const tokens = tokenize(text, [
      ['これ', 'noun'],
      ['は', 'particle', { posDetails: Object.freeze(['係助詞']) }],
      ['は', 'particle', { posDetails: Object.freeze(['係助詞']) }],
      ['問題', 'noun'],
      ['だ', 'auxiliary'],
      ['。', 'symbol']
    ])
    expect(findParticleRepetitionCandidates(tokens)).toEqual([])
  })

  test('終助詞の反復 (ねね) は対象外', () => {
    const text = 'そうだねね。'
    const tokens = tokenize(text, [
      ['そう', 'adverb'],
      ['だ', 'auxiliary'],
      ['ね', 'particle', { posDetails: Object.freeze(['終助詞']) }],
      ['ね', 'particle', { posDetails: Object.freeze(['終助詞']) }],
      ['。', 'symbol']
    ])
    expect(findParticleRepetitionCandidates(tokens)).toEqual([])
  })

  test('間に名詞を挟む「これは花」は報告しない', () => {
    const text = 'これは花です。'
    const tokens = tokenize(text, [
      ['これ', 'noun'],
      ['は', 'particle', { posDetails: Object.freeze(['係助詞']) }],
      ['花', 'noun'],
      ['です', 'auxiliary'],
      ['。', 'symbol']
    ])
    expect(findParticleRepetitionCandidates(tokens)).toEqual([])
  })

  test('引用の内側 (括弧・鉤括弧) は報告しない', () => {
    const text = '「をを」と書く。'
    const tokens = tokenize(text, [
      ['「', 'symbol'],
      ['を', 'particle', CASE],
      ['を', 'particle', CASE],
      ['」', 'symbol'],
      ['と', 'particle', CASE],
      ['書く', 'verb'],
      ['。', 'symbol']
    ])
    expect(findParticleRepetitionCandidates(tokens)).toEqual([])
  })

  test('3連続は2個目と3個目を報告する', () => {
    const text = 'ををを'
    const tokens = tokenize(text, [
      ['を', 'particle', CASE],
      ['を', 'particle', CASE],
      ['を', 'particle', CASE]
    ])
    const results = findParticleRepetitionCandidates(tokens)
    expect(results).toHaveLength(2)
    expect(results.map((r) => r.start)).toEqual([1, 2])
  })

  test('文をまたぐ助詞は隣接扱いしない', () => {
    const text = '終わるをを始まる'
    const tokens = tokenize(text, [
      ['終わる', 'verb'],
      ['を', 'particle', CASE],
      ['を', 'particle', CASE],
      ['始まる', 'verb']
    ]).map((token, index) => (index === 1 ? { ...token, sentenceId: 's1' } : { ...token, sentenceId: 's2' }))
    expect(findParticleRepetitionCandidates(tokens)).toEqual([])
  })

  test('IDはルールIDと位置から決まる', () => {
    const text = 'をを'
    const tokens = tokenize(text, [
      ['を', 'particle', CASE],
      ['を', 'particle', CASE]
    ])
    const results = findParticleRepetitionCandidates(tokens)
    expect(results[0]!.id).toBe(`${PARTICLE_REPETITION_RULE_ID}@1-2-0`)
  })
})
