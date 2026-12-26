import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  COMPLEXITY_DEBOUNCE_MS,
  cancelComplexityAnalysis,
  complexityResult,
  complexityText,
  scheduleComplexityAnalysis
} from '../../src/state/complexity-analysis'

describe('complexity-analysis shared store', () => {
  afterEach(() => {
    cancelComplexityAnalysis()
    vi.useRealTimers()
  })

  test('デバウンス後に結果と対応テキストを更新する', () => {
    vi.useFakeTimers()
    const text = '最初の文です。二番目の文です。'
    scheduleComplexityAnalysis(text)
    expect(complexityText()).not.toBe(text)
    vi.advanceTimersByTime(COMPLEXITY_DEBOUNCE_MS)
    expect(complexityText()).toBe(text)
    expect(complexityResult().length).toBeGreaterThan(0)
  })

  test('計算済みの同じテキストは再度計算予約しない（GutterとDashboardで共有）', () => {
    vi.useFakeTimers()
    const text = '共有テスト用の文章です。もう一文あります。'
    scheduleComplexityAnalysis(text)
    scheduleComplexityAnalysis(text)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(COMPLEXITY_DEBOUNCE_MS)
    expect(complexityText()).toBe(text)

    // 同じテキストをもう一度予約してもタイマーは作られない
    scheduleComplexityAnalysis(text)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('デバウンス中に新しいテキストが来たら最新だけを計算する', () => {
    vi.useFakeTimers()
    const older = '古いテキストです。'
    const latest = '最新のテキストです。内容が更新されました。'
    scheduleComplexityAnalysis(older)
    vi.advanceTimersByTime(100)
    scheduleComplexityAnalysis(latest)
    vi.advanceTimersByTime(COMPLEXITY_DEBOUNCE_MS)
    expect(complexityText()).toBe(latest)
    expect(complexityText()).not.toBe(older)
  })

  test('キャンセルすると保留中の計算を反映しない', () => {
    vi.useFakeTimers()
    const text = 'キャンセル用のテキストです。'
    scheduleComplexityAnalysis(text)
    cancelComplexityAnalysis()
    vi.advanceTimersByTime(COMPLEXITY_DEBOUNCE_MS)
    expect(complexityText()).not.toBe(text)
  })

  test('空テキストは空の結果になる', () => {
    vi.useFakeTimers()
    scheduleComplexityAnalysis('')
    vi.advanceTimersByTime(COMPLEXITY_DEBOUNCE_MS)
    expect(complexityText()).toBe('')
    expect(complexityResult()).toEqual([])
  })
})
