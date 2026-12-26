/**
 * 複雑性スコアの共有ストア。
 *
 * EditorPane の複雑性 Gutter と MetricsDashboard が同じ入力を別々に
 * デバウンス計算していたため、入力ごとに scoreSentenceComplexity が
 * 2回実行されていた。ここでデバウンスと計算結果を共有し、
 * 同じテキストについては1回だけ計算する。
 */
import { createSignal } from 'solid-js'
import { scoreSentenceComplexity, type SentenceComplexity } from '../core/metrics/sentence-complexity'

export const COMPLEXITY_DEBOUNCE_MS = 300

const [text, setText] = createSignal('')
const [result, setResult] = createSignal<SentenceComplexity[]>([])

/** 計算結果と対応するテキスト（行番号の算出に使う） */
export const complexityText = text
export const complexityResult = result

let timer: ReturnType<typeof setTimeout> | undefined
let pendingText: string | null = null
let lastComputedText: string | null = null

/**
 * 複雑性計算をデバウンス予約する。
 * 同じテキストが計算待ちまたは計算済みなら何もしない。
 */
export function scheduleComplexityAnalysis(
  nextText: string,
  delayMs: number = COMPLEXITY_DEBOUNCE_MS
): void {
  if ((pendingText ?? lastComputedText) === nextText) return
  pendingText = nextText
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    const current = pendingText
    pendingText = null
    if (current === null || current === lastComputedText) return
    lastComputedText = current
    setText(current)
    setResult(scoreSentenceComplexity(current))
  }, delayMs)
}

/** 保留中の計算を破棄する（エディタ破棄時など） */
export function cancelComplexityAnalysis(): void {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  pendingText = null
}
