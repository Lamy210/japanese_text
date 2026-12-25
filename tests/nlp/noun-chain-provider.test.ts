import { describe, expect, test } from 'vitest'
import type { MorphToken } from '../../src/core/nlp/types'
import {
  findNounChainCandidates,
  NOUN_CHAIN_RULE_ID
} from '../../src/core/nlp/noun-chain-provider'

function makeToken(surface: string, pos: MorphToken['pos'], start: number, options?: {
  sentenceId?: string
  posDetails?: readonly string[]
  isUnknown?: boolean
}): MorphToken {
  return {
    surface,
    lemma: surface,
    reading: null,
    pos,
    posDetails: options?.posDetails ?? [],
    conjugationType: null,
    conjugationForm: null,
    isUnknown: options?.isUnknown ?? false,
    startUtf16: start,
    endUtf16: start + surface.length,
    regionId: 'r0',
    sentenceId: options?.sentenceId ?? 's0',
    originalFeatures: []
  }
}

function tokenize(parts: ReadonlyArray<[string, MorphToken['pos'], options?: {
  sentenceId?: string
  posDetails?: readonly string[]
  isUnknown?: boolean
}]>): { tokens: MorphToken[]; text: string } {
  let offset = 0
  const tokens: MorphToken[] = []
  for (const [surface, pos, options] of parts) {
    tokens.push(makeToken(surface, pos, offset, options))
    offset += surface.length
  }
  return { tokens, text: parts.map(([s]) => s).join('') }
}

describe('findNounChainCandidates', () => {
  test('3語の名詞連鎖を報告する', () => {
    const { tokens, text } = tokenize([
      ['データ', 'noun'],
      ['取得', 'noun'],
      ['方法', 'noun'],
      ['を', 'particle'],
      ['確認', 'noun']
    ])
    const results = findNounChainCandidates(tokens)
    expect(results).toHaveLength(1)
    const d = results[0]!
    expect(text.slice(d.start, d.end)).toBe('データ取得方法')
    expect(d.fixKind).toBe('none')
    expect(d.message).toContain('名詞が3語連続')
    expect(d.message).toContain('データ取得方法')
  })

  test('2語だけの連鎖は報告しない', () => {
    const { tokens } = tokenize([
      ['データ', 'noun'],
      ['取得', 'noun']
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('短すぎる連鎖は報告しない', () => {
    const { tokens } = tokenize([
      ['案', 'noun'],
      ['内', 'noun'],
      ['書', 'noun']
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('助詞で区切られた名詞は連鎖しない', () => {
    const { tokens } = tokenize([
      ['データ', 'noun'],
      ['の', 'particle'],
      ['取得', 'noun'],
      ['と', 'particle'],
      ['方法', 'noun']
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('固有名詞を含む連鎖は報告しない', () => {
    const { tokens } = tokenize([
      ['東京', 'noun', { posDetails: ['固有名詞'] }],
      ['都', 'noun'],
      ['水道局', 'noun']
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('未知語を含む連鎖は報告しない', () => {
    const { tokens } = tokenize([
      ['データ', 'noun'],
      ['取得', 'noun', { isUnknown: true }],
      ['方法', 'noun']
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('括弧の内側は対象外', () => {
    const { tokens } = tokenize([
      ['（', 'symbol'],
      ['データ', 'noun'],
      ['取得', 'noun'],
      ['方法', 'noun'],
      ['）', 'symbol']
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('文が変われば連鎖しない', () => {
    const { tokens } = tokenize([
      ['データ', 'noun', { sentenceId: 's0' }],
      ['取得', 'noun', { sentenceId: 's0' }],
      ['方法', 'noun', { sentenceId: 's1' }]
    ])
    expect(findNounChainCandidates(tokens)).toEqual([])
  })

  test('複数の連鎖を位置順に報告し id は一意', () => {
    const { tokens } = tokenize([
      ['データ', 'noun'],
      ['取得', 'noun'],
      ['方法', 'noun'],
      ['を', 'particle'],
      ['設定', 'noun'],
      ['変更', 'noun'],
      ['手順', 'noun']
    ])
    const results = findNounChainCandidates(tokens)
    expect(results).toHaveLength(2)
    expect(results[0]!.start).toBeLessThan(results[1]!.start)
    expect(new Set(results.map((r) => r.id)).size).toBe(2)
  })

  test('id はルールID@開始-終了-連番 形式', () => {
    const { tokens } = tokenize([
      ['データ', 'noun'],
      ['取得', 'noun'],
      ['方法', 'noun']
    ])
    const results = findNounChainCandidates(tokens)
    expect(results[0]!.id).toBe(`${NOUN_CHAIN_RULE_ID}@0-7-0`)
  })
})
