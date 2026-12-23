/**
 * 文単位複雑性スコアリングのテスト
 *
 * scoreSentenceComplexity の各因子・オフセット・レベル判定・エッジケースを検証する。
 */
import { describe, expect, it } from 'vitest'
import {
  scoreSentenceComplexity,
  averageComplexityFactors,
  mostComplexSentences,
  WEIGHTS,
  COMPLEXITY_THRESHOLDS,
  type SentenceComplexity,
} from '../../../src/core/metrics/sentence-complexity'

describe('scoreSentenceComplexity', () => {
  // ── 1. 単純な短文が simple になる ──────────────────────────
  it('単純な短文は simple レベルになる', () => {
    // 非常に短い文（述語1つ、読点なし、括弧なし）は simple になる
    const results = scoreSentenceComplexity('完了した。')
    expect(results).toHaveLength(1)
    expect(results[0]!.level).toBe('simple')
    expect(results[0]!.score).toBeLessThan(COMPLEXITY_THRESHOLDS.simpleMax)
  })

  it('標準的な長さの平叙文は moderate 程度になる', () => {
    // 13文字 + 述語1つ = 2.15 で moderate（閾値超えは正常）
    const results = scoreSentenceComplexity('ユーザーは情報を登録する。')
    expect(results).toHaveLength(1)
    expect(results[0]!.level).toBe('moderate')
  })

  // ── 2. 長い多重条件文が complex 以上になる ─────────────────
  it('長い多重条件文は complex 以上になる', () => {
    const text =
      '申請内容に不備がなく、承認者が確認し、必要に応じて追加資料が提出された場合に限り、登録処理を実行する。'
    const results = scoreSentenceComplexity(text)
    expect(results).toHaveLength(1)
    expect(results[0]!.level).toBeOneOf(['complex', 'very-complex'])
    expect(results[0]!.score).toBeGreaterThanOrEqual(COMPLEXITY_THRESHOLDS.moderateMax)
  })

  // ── 3. 各factorの個別検証 ──────────────────────────────────
  describe('factors', () => {
    it('読点カウント: 引用符内の読点は除外される', () => {
      // Intl.Segmenter は「」を文境界として分割する場合があるため、
      // 全結果の合計で検証する
      const results = scoreSentenceComplexity('「これは、テストです。」と彼は言った。')
      expect(results.length).toBeGreaterThanOrEqual(1)
      // 「」内の読点は除外されるため、どの文でも commaCount は 0
      for (const r of results) {
        expect(r.factors.commaCount).toBe(0)
      }
    })

    it('読点カウント: 括弧外の読点のみ数える', () => {
      const results = scoreSentenceComplexity('太郎は（昨日、東京で）会議に出席した。')
      expect(results).toHaveLength(1)
      // （）内の読点は除外、外の読点はないので 0
      expect(results[0]!.factors.commaCount).toBe(0)
    })

    it('読点カウント: 通常の読点を正しく数える', () => {
      const results = scoreSentenceComplexity('朝起きて、顔を洗い、朝食を食べた。')
      expect(results).toHaveLength(1)
      expect(results[0]!.factors.commaCount).toBe(2)
    })

    it('括弧カウント: ペアを正しく数える', () => {
      const results = scoreSentenceComplexity('彼は（注釈付きで）「重要だ」と述べた。')
      expect(results).toHaveLength(1)
      // （）と「」の2ペア
      expect(results[0]!.factors.parenthesisCount).toBe(2)
    })

    it('括弧カウント: 閉じ括弧がない場合は開き括弧を1として数える', () => {
      const results = scoreSentenceComplexity('彼は（注釈付きで重要だと述べた。')
      expect(results).toHaveLength(1)
      expect(results[0]!.factors.parenthesisCount).toBe(1)
    })

    it('条件節カウント: 代表的なマーカーを拾う', () => {
      const results = scoreSentenceComplexity(
        '雨が降ったら中止する。時間があるなら手伝う。'
      )
      // 2文中に「たら」「なら」が各1つ
      const totalClauses = results.reduce((sum, r) => sum + r.factors.clauseCount, 0)
      expect(totalClauses).toBeGreaterThanOrEqual(2)
    })

    it('条件節カウント: 「とき」「時」は直前に用言がある場合のみ', () => {
      const withPredicate = scoreSentenceComplexity('帰るときに連絡する。')
      expect(withPredicate[0]!.factors.clauseCount).toBeGreaterThanOrEqual(1)

      // 「時計」のような名詞中の「時」は拾わない
      const withoutPredicate = scoreSentenceComplexity('時計を確認した。')
      expect(withoutPredicate[0]!.factors.clauseCount).toBe(0)
    })

    it('述語推定: 形式名詞「こと」「もの」で終わる節は述語とみなさない', () => {
      const results = scoreSentenceComplexity('走ることが好きだ。')
      // 「走る」は述語として数えられる可能性があるが、「ことが好きだ」の部分は
      // 形式名詞で終わるため過大評価されない
      expect(results[0]!.factors.predicateCount).toBeLessThanOrEqual(2)
    })
  })

  // ── 4. start/end のオフセット整合性 ────────────────────────
  describe('offsets', () => {
    it('複数文のテキストで全オフセットが text.slice と一致する', () => {
      const text = '最初の文です。二番目の文ですね。最後の文ですよ。'
      const results = scoreSentenceComplexity(text)
      expect(results.length).toBeGreaterThanOrEqual(3)
      for (const r of results) {
        expect(text.slice(r.start, r.end)).toBe(r.text)
      }
    })

    it('改行を含むテキストでもオフセットが正しい', () => {
      const text = '一行目です。\n二行目ですね。'
      const results = scoreSentenceComplexity(text)
      for (const r of results) {
        expect(text.slice(r.start, r.end)).toBe(r.text)
      }
    })
  })

  // ── 5. サロゲートペア対応 ──────────────────────────────────
  it('サロゲートペア（絵文字・𠮷）を含むテキストでオフセットがズレない', () => {
    const text = '😀テストです。𠮷野家でご飯を食べた。'
    const results = scoreSentenceComplexity(text)
    expect(results.length).toBeGreaterThanOrEqual(2)
    for (const r of results) {
      expect(text.slice(r.start, r.end)).toBe(r.text)
    }
  })

  // ── 6. 空入力・構造行のみの入力 ────────────────────────────
  describe('edge cases', () => {
    it('空文字列は空配列を返す', () => {
      expect(scoreSentenceComplexity('')).toEqual([])
    })

    it('空白のみは空配列を返す', () => {
      expect(scoreSentenceComplexity('   \n  \n  ')).toEqual([])
    })

    it('Markdown見出しのみは空配列を返す', () => {
      expect(scoreSentenceComplexity('# 見出し\n## 小見出し')).toEqual([])
    })

    it('コードフェンス内はスコア対象から除外される', () => {
      const text = '```js\nconst x = 1;\n```\nこれは本文です。'
      const results = scoreSentenceComplexity(text)
      // コードブロック内の文は除外され、本文のみが対象
      expect(results.every((r) => !r.text.includes('const'))).toBe(true)
    })

    it('箇条書き行はスコア対象から除外される', () => {
      const text = '- リスト項目1\n- リスト項目2\nこれは本文です。'
      const results = scoreSentenceComplexity(text)
      expect(results.every((r) => !r.text.startsWith('- '))).toBe(true)
    })
  })

  // ── 7. スコアのクランプ ────────────────────────────────────
  it('score が常に 0〜10 に収まる', () => {
    const texts = [
      '短。',
      '非常に長い文章で、たくさんの読点があり、条件節も含まれていて、括弧も（たくさん）あり、さらに「引用」もあり、場合によってはとても複雑になるような文章です。',
      'A'.repeat(500) + '。',
    ]
    for (const text of texts) {
      const results = scoreSentenceComplexity(text)
      for (const r of results) {
        expect(r.score).toBeGreaterThanOrEqual(0)
        expect(r.score).toBeLessThanOrEqual(10)
      }
    }
  })

  // ── 8. 実質のない文のスキップ ──────────────────────────────
  it('実質のない文（日本語文字を含まない等）はスキップされる', () => {
    const results = scoreSentenceComplexity('123.')
    expect(results).toEqual([])
  })

  // ── 9. 定数の export 確認 ──────────────────────────────────
  it('WEIGHTS と COMPLEXITY_THRESHOLDS が export されている', () => {
    expect(WEIGHTS).toBeDefined()
    expect(WEIGHTS.lengthPerChar).toBe(0.05)
    expect(WEIGHTS.comma).toBe(0.8)
    expect(WEIGHTS.predicate).toBe(1.5)
    expect(WEIGHTS.clause).toBe(1.2)
    expect(WEIGHTS.parenthesis).toBe(0.6)

    expect(COMPLEXITY_THRESHOLDS).toBeDefined()
    expect(COMPLEXITY_THRESHOLDS.simpleMax).toBe(2)
    expect(COMPLEXITY_THRESHOLDS.moderateMax).toBe(4.5)
    expect(COMPLEXITY_THRESHOLDS.complexMax).toBe(7)
  })
})

describe('averageComplexityFactors', () => {
  it('空配列はすべて0を返す', () => {
    expect(averageComplexityFactors([])).toEqual({
      length: 0,
      commaCount: 0,
      predicateCount: 0,
      clauseCount: 0,
      parenthesisCount: 0,
    })
  })

  it('文ごとの因子の平均を返す', () => {
    const results = scoreSentenceComplexity(
      'これは短い文です。これは、読点を含むとても長い文章で、条件があれば複雑になり、括弧（挿入）も含む文です。'
    )
    expect(results.length).toBe(2)
    const avg = averageComplexityFactors(results)
    const [a, b] = results
    expect(avg.length).toBeCloseTo((a!.factors.length + b!.factors.length) / 2)
    expect(avg.commaCount).toBeCloseTo((a!.factors.commaCount + b!.factors.commaCount) / 2)
    expect(avg.predicateCount).toBeCloseTo((a!.factors.predicateCount + b!.factors.predicateCount) / 2)
    expect(avg.clauseCount).toBeCloseTo((a!.factors.clauseCount + b!.factors.clauseCount) / 2)
    expect(avg.parenthesisCount).toBeCloseTo((a!.factors.parenthesisCount + b!.factors.parenthesisCount) / 2)
  })
})

describe('mostComplexSentences', () => {
  /** 並び順の検証用に最小限の SentenceComplexity を作る */
  const makeSentence = (
    start: number,
    score: number,
    level: SentenceComplexity['level'] = 'moderate'
  ): SentenceComplexity => ({
    start,
    end: start + 10,
    text: `文${start}`,
    score,
    level,
    factors: { length: 10, commaCount: 0, predicateCount: 1, clauseCount: 0, parenthesisCount: 0 },
  })

  it('スコア降順で既定3件まで返す', () => {
    const results = [makeSentence(0, 2), makeSentence(20, 8), makeSentence(40, 5), makeSentence(60, 1)]
    const top = mostComplexSentences(results)
    expect(top.map((s) => s.score)).toEqual([8, 5, 2])
  })

  it('同点は文書内の出現順で返す', () => {
    const results = [makeSentence(50, 5), makeSentence(10, 5), makeSentence(30, 5)]
    expect(mostComplexSentences(results).map((s) => s.start)).toEqual([10, 30, 50])
  })

  it('limit を指定できる', () => {
    const results = [makeSentence(0, 2), makeSentence(20, 8)]
    expect(mostComplexSentences(results, 1)).toHaveLength(1)
    expect(mostComplexSentences(results, 1)[0]!.score).toBe(8)
  })

  it('入力配列を変更しない', () => {
    const results = Object.freeze([makeSentence(0, 2), makeSentence(20, 8)])
    mostComplexSentences(results)
    expect(results.map((s) => s.score)).toEqual([2, 8])
  })
})
