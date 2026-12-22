/**
 * Simple PPDB Provider のユニットテスト
 *
 * 基本マッチング、固有名詞除外、lemma マッチ、alternatives 集約、決定論的IDを検証する。
 * アサーションは辞書の実データに基づく具体値で行う（条件分岐内でしか検証しない
 * 「空振りしてもパスする」テストは置かない）。
 */

import { beforeAll, describe, expect, test } from 'vitest'
import {
  buildSimplePpdbDictionary,
  ensureSimplePpdbDictionary,
  findParaphraseCandidates,
  getSimplePpdbDictionary,
  SIMPLE_PPDB_RULE_ID
} from '../../src/core/nlp/simple-ppdb-provider'

// 辞書は起動時bundleに含めないため、テストでは明示的にロードする
beforeAll(async () => {
  await ensureSimplePpdbDictionary()
})
import type { MorphToken } from '../../src/core/nlp/types'
import { collectSafeFixes } from '../../src/core/formatter/formatter'
import type { Diagnostic } from '../../src/core/types'

/** テスト用MorphTokenを生成するヘルパー */
function makeToken(
  overrides: Partial<MorphToken> & Pick<MorphToken, 'surface' | 'startUtf16' | 'endUtf16'>
): MorphToken {
  return Object.freeze({
    lemma: null,
    reading: null,
    pos: 'noun' as const,
    posDetails: Object.freeze(['一般', '', '']),
    conjugationType: null,
    conjugationForm: null,
    isUnknown: false,
    regionId: 'test-region',
    sentenceId: 'test-sentence',
    originalFeatures: Object.freeze([]),
    ...overrides
  })
}

/** RawDiagnostic を Diagnostic に持ち上げる (Safe Fix 判定の検証用) */
function toDiagnostic(raw: ReturnType<typeof findParaphraseCandidates>[number]): Diagnostic {
  return {
    id: raw.id,
    ruleId: SIMPLE_PPDB_RULE_ID,
    severity: raw.severity ?? 'info',
    message: raw.message,
    start: raw.start,
    end: raw.end,
    line: 1,
    column: raw.start + 1,
    fixKind: raw.fixKind ?? 'none',
    replacement: raw.replacement,
    alternatives: raw.alternatives,
    source: 'core'
  }
}

describe('PPDB辞書の遅延ロード', () => {
  test('辞書がロードされ、sourceごとにエントリがグループ化される', () => {
    const dict = getSimplePpdbDictionary()!
    // v2スキーマ: 10,000 source語（MIN_PROB=0.3, MAX_SOURCES=10000）
    expect(dict.size).toBe(10000)

    const entries = dict.get('温習')
    expect(entries).toBeDefined()
    expect(entries!.length).toBeGreaterThanOrEqual(1)
    expect(entries![0]!.target).toBe('レビュー')
    expect(entries![0]!.prob).toBeCloseTo(0.968, 3)
  })

  test('同一sourceの複数候補はビルド時に集約されている', () => {
    const dict = getSimplePpdbDictionary()!
    // v2スキーマ: 「尋常科」は targets: ["コース", "本科"] を持つ
    const entries = dict.get('尋常科')
    expect(entries).toBeDefined()
    expect(entries!.length).toBeGreaterThanOrEqual(2)
    expect(entries!.map(e => e.target)).toContain('コース')
    expect(entries!.map(e => e.target)).toContain('本科')
    // v2では同一source内の全targetに代表probが割り当てられる
    expect(entries![0]!.prob).toBe(entries![1]!.prob)
  })

  test('複数候補を持つsourceが存在する', () => {
    const dict = getSimplePpdbDictionary()!
    let multiCount = 0
    for (const [, entries] of dict) {
      if (entries.length > 1) multiCount++
    }
    // v2スキーマ: 193語が複数候補を持つ（MIN_PROB=0.3, MAX_TARGETS=3）
    expect(multiCount).toBe(193)
  })

  test('buildSimplePpdbDictionary は targets を候補リストへ展開する', () => {
    const dict = buildSimplePpdbDictionary({
      entries: [
        { source: '甲', targets: ['A', 'B'], prob: 0.9 },
        { source: '乙', targets: ['C'], prob: 0.4 }
      ]
    })
    expect([...dict.keys()]).toEqual(['甲', '乙'])
    expect(dict.get('甲')?.map((entry) => entry.target)).toEqual(['A', 'B'])
    expect(dict.get('乙')?.[0]?.prob).toBe(0.4)
  })
})

describe('findParaphraseCandidates — 基本マッチング', () => {
  test('名詞がPPDB辞書と一致する場合、suggestion Diagnosticを返す', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '温習', startUtf16: 0, endUtf16: 2 })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.start).toBe(0)
    expect(results[0]!.end).toBe(2)
    expect(results[0]!.severity).toBe('info')
    expect(results[0]!.fixKind).toBe('suggestion')
    expect(results[0]!.replacement).toBe('レビュー')
    expect(results[0]!.alternatives).toBeUndefined()
    expect(results[0]!.message).toContain('温習')
    expect(results[0]!.message).toContain('レビュー')
  })

  test('辞書にないトークンはDiagnosticを生成しない', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '存在しない語', startUtf16: 0, endUtf16: 5 })
    ])
    expect(results).toEqual([])
  })

  test('助詞・助動詞・記号などは対象外', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '温習', startUtf16: 0, endUtf16: 2, pos: 'particle' }),
      makeToken({ surface: '温習', startUtf16: 2, endUtf16: 4, pos: 'auxiliary' }),
      makeToken({ surface: '温習', startUtf16: 4, endUtf16: 6, pos: 'symbol' }),
      makeToken({ surface: '温習', startUtf16: 6, endUtf16: 8, pos: 'adverb' })
    ])
    expect(results).toEqual([])
  })

  test('複数トークンを走査し、位置順にソートして返す', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '温習', startUtf16: 10, endUtf16: 12 }),
      makeToken({ surface: '存在しない', startUtf16: 5, endUtf16: 9 }),
      makeToken({ surface: '講評', startUtf16: 0, endUtf16: 2 })
    ])
    expect(results).toHaveLength(2)
    expect(results.map(r => r.start)).toEqual([0, 10])
    expect(results.map(r => r.replacement)).toEqual(['レビュー', 'レビュー'])
  })

  test('UTF-16オフセットをそのまま使う（サロゲートペアを含む文書）', () => {
    const text = '🚀温習する'
    const start = text.indexOf('温習')
    const results = findParaphraseCandidates([
      makeToken({ surface: '温習', startUtf16: start, endUtf16: start + 2 })
    ])
    expect(results).toHaveLength(1)
    expect(text.slice(results[0]!.start, results[0]!.end)).toBe('温習')
  })
})

describe('findParaphraseCandidates — 固有名詞除外', () => {
  test('posDetails[0] が固有名詞のトークンはスキップされる', () => {
    // 「奈」→「奈良」は辞書に存在するが、固有名詞なら候補を出さない
    const proper = findParaphraseCandidates([
      makeToken({
        surface: '奈',
        startUtf16: 0,
        endUtf16: 1,
        posDetails: Object.freeze(['固有名詞', '地域', '一般'])
      })
    ])
    expect(proper).toEqual([])
  })

  test('同じsurfaceでも一般名詞ならマッチする（除外が品詞由来であることの対照）', () => {
    const common = findParaphraseCandidates([
      makeToken({
        surface: '奈',
        startUtf16: 0,
        endUtf16: 1,
        posDetails: Object.freeze(['一般', '', ''])
      })
    ])
    expect(common).toHaveLength(1)
    expect(common[0]!.replacement).toBe('奈良')
    expect(common[0]!.fixKind).toBe('suggestion')
  })

  test('固有名詞の部分一致表記もスキップされる', () => {
    const results = findParaphraseCandidates([
      makeToken({
        surface: '温習',
        startUtf16: 0,
        endUtf16: 2,
        posDetails: Object.freeze(['固有名詞相当', '組織', ''])
      })
    ])
    expect(results).toEqual([])
  })
})

describe('findParaphraseCandidates — 活用形 (lemma) マッチ', () => {
  test('動詞は活用形ではなくlemmaでマッチする', () => {
    // 辞書: 障る → 傷つける (0.778)。活用形「障っ」でもlemma「障る」でヒット
    const results = findParaphraseCandidates([
      makeToken({
        surface: '障っ',
        lemma: '障る',
        startUtf16: 0,
        endUtf16: 2,
        pos: 'verb',
        posDetails: Object.freeze(['自立', '', '']),
        conjugationType: '五段・ラ行',
        conjugationForm: '連用タ接続'
      })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.replacement).toBe('傷つける')
    expect(results[0]!.fixKind).toBe('suggestion')
    expect(results[0]!.start).toBe(0)
    expect(results[0]!.end).toBe(2)
    expect(results[0]!.message).toContain('障っ')
  })

  test('形容詞もlemmaでマッチする', () => {
    // 辞書: 愛くるしい → かわいい (0.6)
    const results = findParaphraseCandidates([
      makeToken({
        surface: '愛くるしく',
        lemma: '愛くるしい',
        startUtf16: 0,
        endUtf16: 5,
        pos: 'adjective',
        posDetails: Object.freeze(['自立', '', '']),
        conjugationType: '形容詞・イ段',
        conjugationForm: '連用テ接続'
      })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.replacement).toBe('かわいい')
    expect(results[0]!.fixKind).toBe('suggestion')
  })

  test('lemmaがnullの場合はsurfaceにフォールバックする', () => {
    const results = findParaphraseCandidates([
      makeToken({
        surface: '賄う',
        lemma: null,
        startUtf16: 0,
        endUtf16: 2,
        pos: 'verb',
        posDetails: Object.freeze(['自立', '', ''])
      })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.replacement).toBe('カバー')
  })

  test('lemmaが辞書になければsurfaceが一致しても候補を出さない', () => {
    const results = findParaphraseCandidates([
      makeToken({
        surface: '温習',
        lemma: '未知の語',
        startUtf16: 0,
        endUtf16: 2,
        pos: 'verb',
        posDetails: Object.freeze(['自立', '', ''])
      })
    ])
    expect(results).toEqual([])
  })
})

describe('findParaphraseCandidates — alternatives 集約', () => {
  test('同一sourceの複数候補は1件のDiagnosticに集約される', () => {
    // 尋常科 → コース(0.693) / 本科(0.562)
    const results = findParaphraseCandidates([
      makeToken({ surface: '尋常科', startUtf16: 0, endUtf16: 3 })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.replacement).toBe('コース')
    expect(results[0]!.alternatives).toEqual(['本科'])
    expect(results[0]!.fixKind).toBe('suggestion')
  })

  test('集約後もprob最大の候補がreplacementになる', () => {
    const cases = [
      { surface: '執政官', replacement: '行政官', alternatives: ['領事'] },
      { surface: '島中', replacement: '島', alternatives: ['全島'] }
    ] as const
    for (const c of cases) {
      const results = findParaphraseCandidates([
        makeToken({ surface: c.surface, startUtf16: 0, endUtf16: c.surface.length })
      ])
      expect(results).toHaveLength(1)
      expect(results[0]!.replacement).toBe(c.replacement)
      expect(results[0]!.alternatives).toEqual([...c.alternatives])
    }
  })

  test('単一候補のsourceにはalternativesを付けない', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '講評', startUtf16: 0, endUtf16: 2 })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.alternatives).toBeUndefined()
  })
})

describe('findParaphraseCandidates — 決定論的IDと安全性', () => {
  test('idは ruleId + start + end + index で生成される', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '温習', startUtf16: 4, endUtf16: 6 })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.id).toBe(`${SIMPLE_PPDB_RULE_ID}@4-6-0`)
  })

  test('同一入力に対して常に同じid・同じ順序を返す', () => {
    const tokens = [
      makeToken({ surface: '尋常科', startUtf16: 0, endUtf16: 3 }),
      makeToken({ surface: '温習', startUtf16: 3, endUtf16: 5 }),
      makeToken({ surface: '講評', startUtf16: 5, endUtf16: 7 })
    ]
    const first = findParaphraseCandidates(tokens)
    const second = findParaphraseCandidates(tokens)
    expect(first).toHaveLength(3)
    expect(second).toEqual(first)
    expect(first.map(r => r.id)).toEqual([
      `${SIMPLE_PPDB_RULE_ID}@0-3-0`,
      `${SIMPLE_PPDB_RULE_ID}@3-5-0`,
      `${SIMPLE_PPDB_RULE_ID}@5-7-0`
    ])
    expect(new Set(first.map(r => r.id)).size).toBe(first.length)
  })

  test('同一spanの重複トークンは1件に抑止される', () => {
    const results = findParaphraseCandidates([
      makeToken({ surface: '温習', startUtf16: 0, endUtf16: 2 }),
      makeToken({ surface: '温習', startUtf16: 0, endUtf16: 2 })
    ])
    expect(results).toHaveLength(1)
    expect(results[0]!.id).toBe(`${SIMPLE_PPDB_RULE_ID}@0-2-0`)
  })

  test('生成される診断は決してSafe Fixにならない', () => {
    const tokens = [
      makeToken({ surface: '温習', startUtf16: 0, endUtf16: 2 }),
      makeToken({ surface: '尋常科', startUtf16: 2, endUtf16: 5 }),
      makeToken({
        surface: '障っ',
        lemma: '障る',
        startUtf16: 5,
        endUtf16: 7,
        pos: 'verb',
        posDetails: Object.freeze(['自立', '', ''])
      }),
      makeToken({
        surface: '愛くるしく',
        lemma: '愛くるしい',
        startUtf16: 7,
        endUtf16: 12,
        pos: 'adjective',
        posDetails: Object.freeze(['自立', '', ''])
      })
    ]
    const results = findParaphraseCandidates(tokens)
    expect(results).toHaveLength(4)
    for (const raw of results) {
      expect(raw.fixKind).toBe('suggestion')
      expect(raw.severity).toBe('info')
    }
    expect(collectSafeFixes(results.map(toDiagnostic))).toEqual([])
  })
})
