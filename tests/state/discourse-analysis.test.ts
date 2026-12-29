import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  DISCOURSE_DEBOUNCE_MS,
  cancelDiscourseAnalysis,
  discourseResult,
  discourseTokens,
  scheduleDiscourseAnalysis
} from '../../src/state/discourse-analysis'
import type { MorphToken } from '../../src/core/nlp/types'

function token(
  surface: string,
  lemma: string,
  pos: MorphToken['pos'],
  regionId: string,
  offset: number
): MorphToken {
  return {
    surface,
    lemma,
    reading: null,
    pos,
    posDetails: [],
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

/** 隣接2段落。内容語は「設計」のみ共有（Jaccard 1/5 = 0.2 → normal） */
function twoParagraphTokens(): MorphToken[] {
  return [
    token('設計', '設計', 'noun', 'p1', 0),
    token('方針', '方針', 'noun', 'p1', 2),
    token('確認', '確認', 'noun', 'p1', 4),
    token('設計', '設計', 'noun', 'p2', 10),
    token('実装', '実装', 'noun', 'p2', 12),
    token('手順', '手順', 'noun', 'p2', 14)
  ]
}

describe('discourse-analysis shared store', () => {
  afterEach(() => {
    cancelDiscourseAnalysis()
    vi.useRealTimers()
  })

  test('デバウンス後にトークン列と段落類似度の結果を更新する', () => {
    vi.useFakeTimers()
    const tokens = twoParagraphTokens()
    scheduleDiscourseAnalysis(tokens)
    expect(discourseTokens()).not.toBe(tokens)
    vi.advanceTimersByTime(DISCOURSE_DEBOUNCE_MS)
    expect(discourseTokens()).toBe(tokens)
    const result = discourseResult()
    expect(result).not.toBeNull()
    expect(result!.pairs).toHaveLength(1)
    expect(result!.pairs[0]!.jaccard).toBeCloseTo(0.2)
    expect(result!.pairs[0]!.level).toBe('normal')
    expect(result!.abruptCount).toBe(0)
    expect(result!.repetitiveCount).toBe(0)
  })

  test('同じトークン配列の参照は計算待ち・計算済みなら再予約しない', () => {
    vi.useFakeTimers()
    const tokens = twoParagraphTokens()
    scheduleDiscourseAnalysis(tokens)
    scheduleDiscourseAnalysis(tokens)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(DISCOURSE_DEBOUNCE_MS)

    // 計算済みの同じ参照を再度予約してもタイマーは作られない（Snapshot再利用で再計算しない）
    scheduleDiscourseAnalysis(tokens)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('デバウンス中に新しいトークン列が来たら最新だけを計算する', () => {
    vi.useFakeTimers()
    const older = [token('設計', '設計', 'noun', 'p1', 0)]
    const latest = twoParagraphTokens()
    scheduleDiscourseAnalysis(older)
    vi.advanceTimersByTime(100)
    scheduleDiscourseAnalysis(latest)
    vi.advanceTimersByTime(DISCOURSE_DEBOUNCE_MS)
    expect(discourseTokens()).toBe(latest)
    expect(discourseTokens()).not.toBe(older)
  })

  test('キャンセルすると保留中の計算を反映しない', () => {
    vi.useFakeTimers()
    const tokens = twoParagraphTokens()
    const before = discourseResult()
    scheduleDiscourseAnalysis(tokens)
    cancelDiscourseAnalysis()
    vi.advanceTimersByTime(DISCOURSE_DEBOUNCE_MS)
    expect(discourseTokens()).not.toBe(tokens)
    expect(discourseResult()).toBe(before)
  })

  test('空トークン列はペアなしのサマリーになる', () => {
    vi.useFakeTimers()
    const empty: MorphToken[] = []
    scheduleDiscourseAnalysis(empty)
    vi.advanceTimersByTime(DISCOURSE_DEBOUNCE_MS)
    expect(discourseTokens()).toBe(empty)
    const result = discourseResult()
    expect(result).not.toBeNull()
    expect(result!.pairs).toEqual([])
    expect(result!.abruptCount).toBe(0)
    expect(result!.repetitiveCount).toBe(0)
  })
})
