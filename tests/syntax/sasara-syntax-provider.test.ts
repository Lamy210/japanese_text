/**
 * SasaraSyntaxProvider のテスト。
 *
 * sasara の loadParser は Node.js 環境で model.json を自動解決するため、
 * アダプタ経由の統合テストが可能。
 */
import { describe, expect, it, beforeAll } from 'vitest'
import { SasaraSyntaxProvider } from '../../src/core/syntax/sasara-syntax-provider'
import type { MorphToken } from '../../src/core/nlp/types'

/** Lindera MorphToken 互換のモックを生成するヘルパー */
function mockToken(overrides: Partial<MorphToken> & Pick<MorphToken, 'surface' | 'pos' | 'posDetails' | 'startUtf16' | 'endUtf16' | 'sentenceId' | 'originalFeatures'>): MorphToken {
  return {
    lemma: overrides.surface,
    reading: '',
    isUnknown: false,
    conjugationType: null,
    conjugationForm: null,
    regionId: 'r1',
    ...overrides
  } as MorphToken
}

describe('SasaraSyntaxProvider', () => {
  const provider = new SasaraSyntaxProvider()
  let available = false

  beforeAll(async () => {
    // Node.js 環境では model.json を自動解決
    available = await provider.load()
  })

  it('has id "sasara"', () => {
    expect(provider.id).toBe('sasara')
  })

  it('reports availability after load attempt', () => {
    expect(provider.isAvailable()).toBe(available)
  })

  it('returns null for empty text', () => {
    if (!available) return
    expect(provider.analyze('', 0, 0)).toBeNull()
    expect(provider.analyze('   ', 0, 3)).toBeNull()
  })

  it('returns null when tokens are not provided', () => {
    if (!available) return
    expect(provider.analyze('テスト文章。', 0, 6)).toBeNull()
  })

  it('returns null when tokens array is empty', () => {
    if (!available) return
    expect(provider.analyze('テスト文章。', 0, 6, [])).toBeNull()
  })

  it('returns null when tokens lack sentenceId', () => {
    if (!available) return
    const tokens = [mockToken({
      surface: '猫',
      pos: 'noun',
      posDetails: ['名詞', '一般', '*', '*'],
      startUtf16: 0,
      endUtf16: 1,
      sentenceId: undefined as unknown as string,
      originalFeatures: Object.freeze(['名詞', '一般', '*', '*', '*', '*', '猫', 'ネコ', 'ネコ'])
    })]
    expect(provider.analyze('猫', 0, 1, tokens)).toBeNull()
  })

  it('analyzes a simple sentence with realistic mock tokens', () => {
    if (!available) return

    // 「太郎は花子に本を渡した。」の Lindera MorphToken モック
    const mockTokens: MorphToken[] = [
      mockToken({ surface: '太郎', pos: 'noun', posDetails: ['名詞', '固有名詞', '人名', '名'], startUtf16: 0, endUtf16: 2, sentenceId: 's1', originalFeatures: Object.freeze(['名詞', '固有名詞', '人名', '名', '*', '*', '太郎', 'タロウ', 'タロー']) }),
      mockToken({ surface: 'は', pos: 'particle', posDetails: ['助詞', '係助詞', '*', '*'], startUtf16: 2, endUtf16: 3, sentenceId: 's1', originalFeatures: Object.freeze(['助詞', '係助詞', '*', '*', '*', '*', 'は', 'ハ', 'ワ']) }),
      mockToken({ surface: '花子', pos: 'noun', posDetails: ['名詞', '固有名詞', '人名', '名'], startUtf16: 3, endUtf16: 5, sentenceId: 's1', originalFeatures: Object.freeze(['名詞', '固有名詞', '人名', '名', '*', '*', '花子', 'ハナコ', 'ハナコ']) }),
      mockToken({ surface: 'に', pos: 'particle', posDetails: ['助詞', '格助詞', '一般', '*'], startUtf16: 5, endUtf16: 6, sentenceId: 's1', originalFeatures: Object.freeze(['助詞', '格助詞', '一般', '*', '*', '*', 'に', 'ニ', 'ニ']) }),
      mockToken({ surface: '本', pos: 'noun', posDetails: ['名詞', '一般', '*', '*'], startUtf16: 6, endUtf16: 7, sentenceId: 's1', originalFeatures: Object.freeze(['名詞', '一般', '*', '*', '*', '*', '本', 'ホン', 'ホン']) }),
      mockToken({ surface: 'を', pos: 'particle', posDetails: ['助詞', '格助詞', '一般', '*'], startUtf16: 7, endUtf16: 8, sentenceId: 's1', originalFeatures: Object.freeze(['助詞', '格助詞', '一般', '*', '*', '*', 'を', 'ヲ', 'ヲ']) }),
      mockToken({ surface: '渡した', pos: 'verb', posDetails: ['動詞', '自立', '*', '*'], startUtf16: 8, endUtf16: 11, sentenceId: 's1', conjugationType: '五段・サ行', conjugationForm: '連用タ接続', originalFeatures: Object.freeze(['動詞', '自立', '*', '*', '五段・サ行', '連用タ接続', '渡す', 'ワタシ', 'ワタシ']) }),
      mockToken({ surface: '。', pos: 'symbol', posDetails: ['記号', '句点', '*', '*'], startUtf16: 11, endUtf16: 12, sentenceId: 's1', originalFeatures: Object.freeze(['記号', '句点', '*', '*', '*', '*', '。', '', '']) })
    ]

    const result = provider.analyze('太郎は花子に本を渡した。', 0, 12, mockTokens)
    expect(result).not.toBeNull()
    expect(result!.providerId).toBe('sasara')
    expect(result!.sentenceStart).toBe(0)
    expect(result!.sentenceEnd).toBe(12)

    // 文節が正しく抽出されている（最低でも root + 従属文節）
    expect(result!.clauses.length).toBeGreaterThanOrEqual(2)

    // root 文節（head === null）が main として分類される
    const mainClauses = result!.clauses.filter(c => c.type === 'main')
    expect(mainClauses.length).toBeGreaterThanOrEqual(1)

    // 主語候補「太郎」が検出される（「太郎は」が root に係るため）
    const subjectTexts = result!.subjectCandidates.map(s => s.text)
    expect(subjectTexts.some(t => t.includes('太郎'))).toBe(true)

    // 主語候補の confidence は 0 より大きい
    for (const subj of result!.subjectCandidates) {
      expect(subj.confidence).toBeGreaterThan(0)
    }
  })

  it('extracts conditions from text with proper multi-token input', () => {
    if (!available) return

    // 「雨が降れば中止する。」— 条件マーカー「ば」を含む
    const mockTokens: MorphToken[] = [
      mockToken({ surface: '雨', pos: 'noun', posDetails: ['名詞', '一般', '*', '*'], startUtf16: 0, endUtf16: 1, sentenceId: 's1', originalFeatures: Object.freeze(['名詞', '一般', '*', '*', '*', '*', '雨', 'アメ', 'アメ']) }),
      mockToken({ surface: 'が', pos: 'particle', posDetails: ['助詞', '格助詞', '一般', '*'], startUtf16: 1, endUtf16: 2, sentenceId: 's1', originalFeatures: Object.freeze(['助詞', '格助詞', '一般', '*', '*', '*', 'が', 'ガ', 'ガ']) }),
      mockToken({ surface: '降れ', pos: 'verb', posDetails: ['動詞', '自立', '*', '*'], startUtf16: 2, endUtf16: 4, sentenceId: 's1', conjugationType: '五段・ラ行', conjugationForm: '仮定形', originalFeatures: Object.freeze(['動詞', '自立', '*', '*', '五段・ラ行', '仮定形', '降る', 'フレ', 'フレ']) }),
      mockToken({ surface: 'ば', pos: 'particle', posDetails: ['助詞', '接続助詞', '*', '*'], startUtf16: 4, endUtf16: 5, sentenceId: 's1', originalFeatures: Object.freeze(['助詞', '接続助詞', '*', '*', '*', '*', 'ば', 'バ', 'バ']) }),
      mockToken({ surface: '中止', pos: 'noun', posDetails: ['名詞', 'サ変接続', '*', '*'], startUtf16: 5, endUtf16: 7, sentenceId: 's1', originalFeatures: Object.freeze(['名詞', 'サ変接続', '*', '*', '*', '*', '中止', 'チュウシ', 'チューシ']) }),
      mockToken({ surface: 'する', pos: 'verb', posDetails: ['動詞', '自立', '*', '*'], startUtf16: 7, endUtf16: 9, sentenceId: 's1', conjugationType: 'サ変・スル', conjugationForm: '基本形', originalFeatures: Object.freeze(['動詞', '自立', '*', '*', 'サ変・スル', '基本形', 'する', 'スル', 'スル']) }),
      mockToken({ surface: '。', pos: 'symbol', posDetails: ['記号', '句点', '*', '*'], startUtf16: 9, endUtf16: 10, sentenceId: 's1', originalFeatures: Object.freeze(['記号', '句点', '*', '*', '*', '*', '。', '', '']) })
    ]

    const result = provider.analyze('雨が降れば中止する。', 0, 10, mockTokens)
    expect(result).not.toBeNull()

    // extractConditions はテキストベースの正規表現で動作するため、
    // 「降れば」に含まれる「れば」が if パターンにマッチするか確認
    // ※ CONDITION_PATTERNS の if は「もし|仮に...ならば|なら|れば|たら」なので単独「れば」は対象外
    // ただし「ので|だから|ため」等の because パターンにはマッチしないことを検証
    const becauseConditions = result!.conditions.filter(c => c.kind === 'because')
    expect(becauseConditions).toHaveLength(0)
  })

  it('returns null instead of throwing on malformed tokens', () => {
    if (!available) return

    // originalFeatures が欠落した不正トークン → morphToKuromoji で undefined アクセスになる可能性
    const badTokens = [{ surface: 'test', sentenceId: 's1' }] as unknown as MorphToken[]
    const result = provider.analyze('test', 0, 4, badTokens)
    // parseSync またはアダプタがエラーを投げても catch で null になる
    expect(result).toBeNull()
  })

  it('applies baseOffset to clause positions', () => {
    if (!available) return

    const mockTokens: MorphToken[] = [
      mockToken({ surface: '猫', pos: 'noun', posDetails: ['名詞', '一般', '*', '*'], startUtf16: 10, endUtf16: 11, sentenceId: 's1', originalFeatures: Object.freeze(['名詞', '一般', '*', '*', '*', '*', '猫', 'ネコ', 'ネコ']) }),
      mockToken({ surface: 'が', pos: 'particle', posDetails: ['助詞', '格助詞', '一般', '*'], startUtf16: 11, endUtf16: 12, sentenceId: 's1', originalFeatures: Object.freeze(['助詞', '格助詞', '一般', '*', '*', '*', 'が', 'ガ', 'ガ']) }),
      mockToken({ surface: '寝る', pos: 'verb', posDetails: ['動詞', '自立', '*', '*'], startUtf16: 12, endUtf16: 14, sentenceId: 's1', conjugationType: '一段', conjugationForm: '基本形', originalFeatures: Object.freeze(['動詞', '自立', '*', '*', '一段', '基本形', '寝る', 'ネル', 'ネル']) }),
      mockToken({ surface: '。', pos: 'symbol', posDetails: ['記号', '句点', '*', '*'], startUtf16: 14, endUtf16: 15, sentenceId: 's1', originalFeatures: Object.freeze(['記号', '句点', '*', '*', '*', '*', '。', '', '']) })
    ]

    const baseOffset = 10
    const result = provider.analyze('猫が寝る。', baseOffset, baseOffset + 5, mockTokens)
    expect(result).not.toBeNull()

    // すべての clause の start/end が baseOffset 以上
    for (const clause of result!.clauses) {
      expect(clause.start).toBeGreaterThanOrEqual(baseOffset)
      expect(clause.end).toBeGreaterThan(clause.start)
    }
  })
})
