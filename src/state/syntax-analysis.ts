/**
 * 構文解析の共有ストア。
 *
 * EditorPane のカーソル移動に追従して現在文の SyntaxView を計算する。
 * complexity-analysis.ts と同様にデバウンス付きで、同じ文については再計算しない。
 */
import { createSignal } from 'solid-js'
import type { SyntaxView, SyntaxProvider } from '../core/syntax/types'
import { SimpleSyntaxProvider } from '../core/syntax/simple-syntax-provider'
import { splitSentences } from '../core/text/segmenter'

export const SYNTAX_DEBOUNCE_MS = 300

const [syntaxView, setSyntaxView] = createSignal<SyntaxView | null>(null)
const [providerId, setProviderId] = createSignal<string>('simple')

/** 現在の構文ビュー */
export const currentSyntaxView = syntaxView
/** 使用中の Provider ID */
export const activeSyntaxProviderId = providerId

let timer: ReturnType<typeof setTimeout> | undefined
let pendingKey: string | null = null
let lastComputedKey: string | null = null

// Provider インスタンス（SimpleSyntaxProvider はステートレスなので単一インスタンスで十分）
const simpleProvider: SyntaxProvider = new SimpleSyntaxProvider()

/**
 * カーソル位置の文の構文解析を予約する。
 *
 * @param text - 文書全体のテキスト
 * @param cursorOffset - 現在のカーソルオフセット
 * @param delayMs - デバウンス時間（ms）
 */
export function scheduleSyntaxAnalysis(
  text: string,
  cursorOffset: number,
  delayMs: number = SYNTAX_DEBOUNCE_MS
): void {
  // カーソルが属する文を特定
  const sentences = splitSentences(text)
  const sentence = sentences.find((s) => cursorOffset >= s.start && cursorOffset < s.end)
  if (sentence === undefined) {
    // 文末や空行など、文の外にいる場合はクリア
    if (pendingKey !== null || lastComputedKey !== null) {
      pendingKey = null
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      setSyntaxView(null)
      lastComputedKey = null
    }
    return
  }

  const key = `${sentence.start}:${sentence.end}`
  if (key === (pendingKey ?? lastComputedKey)) return

  pendingKey = key
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    if (pendingKey !== key) return
    pendingKey = null

    const sentenceText = text.slice(sentence.start, sentence.end)
    // SimpleSyntaxProvider はトークン不要（第4引数省略）
    const view = simpleProvider.analyze(sentenceText, sentence.start, sentence.end)
    lastComputedKey = key
    setSyntaxView(view)
    setProviderId(simpleProvider.id)
  }, delayMs)
}

/** 保留中の解析を破棄する */
export function cancelSyntaxAnalysis(): void {
  if (timer !== undefined) {
    clearTimeout(timer)
    timer = undefined
  }
  pendingKey = null
}
