/**
 * 談話解析（段落類似度）の共有ストア。
 *
 * MetricsDashboard が MorphToken 列から段落間の類似度を計算する。
 * NLP Worker から届くトークン列は同じ revision であれば参照が使い回されるため、
 * 参照等価性でデバウンス予約をスキップして無駄な再計算を避ける。
 */
import { createSignal } from 'solid-js'
import {
  computeParagraphSimilarity,
  type ParagraphSimilaritySummary
} from '../core/metrics/paragraph-similarity'
import type { MorphToken } from '../core/nlp/types'

export const DISCOURSE_DEBOUNCE_MS = 300

const [tokens, setTokens] = createSignal<readonly MorphToken[]>([])
const [result, setResult] = createSignal<ParagraphSimilaritySummary | null>(null)

/** 計算結果と対応するトークン列 */
export const discourseTokens = tokens
export const discourseResult = result

let timer: ReturnType<typeof setTimeout> | undefined
let pendingTokens: readonly MorphToken[] | null = null
let lastComputedTokens: readonly MorphToken[] | null = null

/**
 * 段落類似度計算をデバウンス予約する。
 * 同じトークン配列の参照が計算待ちまたは計算済みなら何もしない。
 */
export function scheduleDiscourseAnalysis(
  nextTokens: readonly MorphToken[],
  delayMs: number = DISCOURSE_DEBOUNCE_MS
): void {
  if (pendingTokens === nextTokens || lastComputedTokens === nextTokens) return
  pendingTokens = nextTokens
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    const current = pendingTokens
    pendingTokens = null
    if (current === null || current === lastComputedTokens) return
    lastComputedTokens = current
    setTokens(current)
    setResult(computeParagraphSimilarity(current))
  }, delayMs)
}

/** 保留中の計算を破棄する */
export function cancelDiscourseAnalysis(): void {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  pendingTokens = null
}
