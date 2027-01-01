import { describe, expect, it } from 'vitest'
import { loadParser } from 'sasara'
import { morphToKuromoji, morphTokensToKuromoji } from '../../src/core/nlp/sasara-adapter'
import type { MorphToken } from '../../src/core/nlp/types'

/** テスト用の MorphToken を生成するヘルパー */
function makeToken(overrides: Partial<MorphToken> & Pick<MorphToken, 'surface'>): MorphToken {
  return Object.freeze({
    surface: overrides.surface,
    lemma: overrides.lemma ?? null,
    reading: overrides.reading ?? null,
    pos: overrides.pos ?? 'noun',
    posDetails: Object.freeze(overrides.posDetails ?? []),
    conjugationType: overrides.conjugationType ?? null,
    conjugationForm: overrides.conjugationForm ?? null,
    isUnknown: overrides.isUnknown ?? false,
    startUtf16: overrides.startUtf16 ?? 0,
    endUtf16: overrides.endUtf16 ?? overrides.surface.length,
    regionId: overrides.regionId ?? 'r0',
    sentenceId: overrides.sentenceId ?? 's0',
    originalFeatures: Object.freeze(overrides.originalFeatures ?? [])
  })
}

describe('sasara-adapter (PoC)', () => {
  describe('morphToKuromoji', () => {
    it('IPADIC 素性を KuromojiToken フィールドに正しくマッピングする', () => {
      const token = makeToken({
        surface: '太郎',
        lemma: '太郎',
        reading: 'タロウ',
        pos: 'noun',
        posDetails: ['固有名詞', '人名', '名'],
        conjugationType: null,
        conjugationForm: null,
        isUnknown: false,
        startUtf16: 0,
        endUtf16: 2,
        sentenceId: 's0',
        originalFeatures: ['名詞', '固有名詞', '人名', '名', '*', '*', '太郎', 'タロウ', 'タロー']
      })

      const result = morphToKuromoji(token)

      expect(result.surface_form).toBe('太郎')
      expect(result.pos).toBe('名詞')
      expect(result.pos_detail_1).toBe('固有名詞')
      expect(result.pos_detail_2).toBe('人名')
      expect(result.pos_detail_3).toBe('名')
      expect(result.conjugated_type).toBe('*')
      expect(result.conjugated_form).toBe('*')
      expect(result.basic_form).toBe('太郎')
      expect(result.reading).toBe('タロウ')
      expect(result.pronunciation).toBe('タロー')
      expect(result.word_type).toBe('KNOWN')
      expect(result.word_id).toBe(0)
      // word_position は 1-origin
      expect(result.word_position).toBe(1)
    })

    it('unknown 語は word_type=UNKNOWN になる', () => {
      const token = makeToken({
        surface: 'xyz',
        isUnknown: true,
        originalFeatures: ['名詞', 'サ変接続', '*', '*']
      })
      const result = morphToKuromoji(token)
      expect(result.word_type).toBe('UNKNOWN')
    })

    it('null フィールドは "*" にフォールバックする', () => {
      const token = makeToken({
        surface: '走っ',
        lemma: null,
        reading: null,
        conjugationType: null,
        conjugationForm: null,
        originalFeatures: ['動詞', '自立', '*', '*', '五段・ラ行', '連用タ接続', '走る', 'ハシッ', 'ハシッ']
      })
      const result = morphToKuromoji(token)
      expect(result.basic_form).toBe('*')
      expect(result.reading).toBe('*')
      expect(result.conjugated_type).toBe('*')
      expect(result.conjugated_form).toBe('*')
    })

    it('originalFeatures が空でもクラッシュしない', () => {
      const token = makeToken({
        surface: '。',
        originalFeatures: []
      })
      const result = morphToKuromoji(token)
      expect(result.pos).toBe('*')
      expect(result.pos_detail_1).toBe('*')
    })

    it('助詞「は」の IPADIC 素性が sasara の期待する形式になる', () => {
      const token = makeToken({
        surface: 'は',
        lemma: 'は',
        reading: 'ハ',
        pos: 'particle',
        posDetails: ['係助詞', '*', '*'],
        startUtf16: 2,
        originalFeatures: ['助詞', '係助詞', '*', '*', '*', '*', 'は', 'ハ', 'ワ']
      })
      const result = morphToKuromoji(token)
      expect(result.pos).toBe('助詞')
      expect(result.pos_detail_1).toBe('係助詞')
      // word_position は 1-origin なので startUtf16=2 → 3
      expect(result.word_position).toBe(3)
    })
  })

  describe('morphTokensToKuromoji', () => {
    it('指定した sentenceId のトークンのみを変換する', () => {
      const tokens = [
        makeToken({ surface: '太郎', sentenceId: 's0', startUtf16: 0 }),
        makeToken({ surface: 'は', sentenceId: 's0', startUtf16: 2 }),
        makeToken({ surface: '花子', sentenceId: 's1', startUtf16: 4 }),
        makeToken({ surface: 'に', sentenceId: 's1', startUtf16: 6 })
      ]

      const result = morphTokensToKuromoji(tokens, 's0')
      expect(result).toHaveLength(2)
      expect(result[0].surface_form).toBe('太郎')
      expect(result[1].surface_form).toBe('は')
    })

    it('該当する文がない場合は空配列を返す', () => {
      const tokens = [
        makeToken({ surface: '太郎', sentenceId: 's0' })
      ]
      const result = morphTokensToKuromoji(tokens, 's99')
      expect(result).toEqual([])
    })
  })

  describe('sasara parseSync integration (PoC)', () => {
    it('Lindera 由来の KuromojiToken で sasara が文節係り受けを解析できる', async () => {
      // 「太郎は花子に本を渡した。」の Lindera/IPADIC 出力を模倣した MorphToken 配列
      const tokens: MorphToken[] = [
        makeToken({ surface: '太郎', lemma: '太郎', reading: 'タロウ', pos: 'noun', startUtf16: 0, endUtf16: 2, sentenceId: 's0', originalFeatures: ['名詞', '固有名詞', '人名', '名', '*', '*', '太郎', 'タロウ', 'タロー'] }),
        makeToken({ surface: 'は', lemma: 'は', reading: 'ハ', pos: 'particle', startUtf16: 2, endUtf16: 3, sentenceId: 's0', originalFeatures: ['助詞', '係助詞', '*', '*', '*', '*', 'は', 'ハ', 'ワ'] }),
        makeToken({ surface: '花子', lemma: '花子', reading: 'ハナコ', pos: 'noun', startUtf16: 3, endUtf16: 5, sentenceId: 's0', originalFeatures: ['名詞', '固有名詞', '人名', '名', '*', '*', '花子', 'ハナコ', 'ハナコ'] }),
        makeToken({ surface: 'に', lemma: 'に', reading: 'ニ', pos: 'particle', startUtf16: 5, endUtf16: 6, sentenceId: 's0', originalFeatures: ['助詞', '格助詞', '一般', '*', '*', '*', 'に', 'ニ', 'ニ'] }),
        makeToken({ surface: '本', lemma: '本', reading: 'ホン', pos: 'noun', startUtf16: 6, endUtf16: 7, sentenceId: 's0', originalFeatures: ['名詞', '一般', '*', '*', '*', '*', '本', 'ホン', 'ホン'] }),
        makeToken({ surface: 'を', lemma: 'を', reading: 'ヲ', pos: 'particle', startUtf16: 7, endUtf16: 8, sentenceId: 's0', originalFeatures: ['助詞', '格助詞', '一般', '*', '*', '*', 'を', 'ヲ', 'ヲ'] }),
        makeToken({ surface: '渡し', lemma: '渡す', reading: 'ワタシ', pos: 'verb', startUtf16: 8, endUtf16: 10, sentenceId: 's0', conjugationType: '五段・サ行', conjugationForm: '連用形', originalFeatures: ['動詞', '自立', '*', '*', '五段・サ行', '連用形', '渡す', 'ワタシ', 'ワタシ'] }),
        makeToken({ surface: 'た', lemma: 'た', reading: 'タ', pos: 'auxiliary', startUtf16: 10, endUtf16: 11, sentenceId: 's0', conjugationType: '特殊・タ', conjugationForm: '基本形', originalFeatures: ['助動詞', '*', '*', '*', '特殊・タ', '基本形', 'た', 'タ', 'タ'] }),
        makeToken({ surface: '。', lemma: '。', reading: '。', pos: 'symbol', startUtf16: 11, endUtf16: 12, sentenceId: 's0', originalFeatures: ['記号', '句点', '*', '*', '*', '*', '。', '。', '。'] })
      ]

      const kuromojiTokens = morphTokensToKuromoji(tokens, 's0')
      expect(kuromojiTokens.length).toBe(9)

      // sasara のパーサーをロード（Node.js 環境では model.json を自動解決）
      const parser = await loadParser()
      const bunsetsu = parser.parseSync(kuromojiTokens)

      // 文節が正しく分割されていること
      expect(bunsetsu.length).toBeGreaterThanOrEqual(3)

      // 各文節が surface を持つこと
      for (const b of bunsetsu) {
        expect(b.surface.length).toBeGreaterThan(0)
        expect(typeof b.index).toBe('number')
        // head は null（root）または数値（係り先インデックス）
        expect(b.head === null || typeof b.head === 'number').toBe(true)
      }

      // root（述語を含む最終文節）の head は null
      const root = bunsetsu.find(b => b.head === null)
      expect(root).toBeDefined()
      expect(root!.surface).toContain('渡し')

      // 「太郎は」が「渡した。」に係っていること
      const taroBunsetsu = bunsetsu.find(b => b.surface.startsWith('太郎'))
      expect(taroBunsetsu).toBeDefined()
      expect(taroBunsetsu!.head).toBe(root!.index)
    })

    it('信頼度スコア付きで解析できる', async () => {
      const tokens: MorphToken[] = [
        makeToken({ surface: '猫', lemma: '猫', reading: 'ネコ', pos: 'noun', startUtf16: 0, endUtf16: 1, sentenceId: 's0', originalFeatures: ['名詞', '一般', '*', '*', '*', '*', '猫', 'ネコ', 'ネコ'] }),
        makeToken({ surface: 'が', lemma: 'が', reading: 'ガ', pos: 'particle', startUtf16: 1, endUtf16: 2, sentenceId: 's0', originalFeatures: ['助詞', '格助詞', '一般', '*', '*', '*', 'が', 'ガ', 'ガ'] }),
        makeToken({ surface: '寝る', lemma: '寝る', reading: 'ネル', pos: 'verb', startUtf16: 2, endUtf16: 4, sentenceId: 's0', conjugationType: '一段', conjugationForm: '基本形', originalFeatures: ['動詞', '自立', '*', '*', '一段', '基本形', '寝る', 'ネル', 'ネル'] }),
        makeToken({ surface: '。', lemma: '。', reading: '。', pos: 'symbol', startUtf16: 4, endUtf16: 5, sentenceId: 's0', originalFeatures: ['記号', '句点', '*', '*', '*', '*', '。', '。', '。'] })
      ]

      const kuromojiTokens = morphTokensToKuromoji(tokens, 's0')
      const parser = await loadParser({ confidence: true })
      const bunsetsu = parser.parseSync(kuromojiTokens, true)

      expect(bunsetsu.length).toBeGreaterThanOrEqual(2)
      // 信頼度スコアが付与されていること
      const nonRoot = bunsetsu.filter(b => b.head !== null)
      for (const b of nonRoot) {
        expect((b as any).confidence).toBeDefined()
        expect(typeof (b as any).confidence.probability).toBe('number')
      }
    })
  })
})
