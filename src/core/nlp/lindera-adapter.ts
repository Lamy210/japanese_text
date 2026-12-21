/**
 * Lindera WASM → MorphToken adapter.
 *
 * IPADIC details[] のマッピング:
 *   details[0] = 品詞
 *   details[1] = 品詞細分類1
 *   details[2] = 品詞細分類2
 *   details[3] = 品詞細分類3
 *   details[4] = 活用型
 *   details[5] = 活用形
 *   details[6] = 原形
 *   details[7] = 読み
 *   details[8] = 発音
 */
import { Utf8OffsetMap } from './offset-map'
import type { MorphToken, ProseRegion } from './types'

// Lindera WASM のトークン型（plain JS object）
export interface LinderaToken {
  readonly surface: string
  readonly byteStart: number
  readonly byteEnd: number
  readonly position: number
  readonly wordId: number
  readonly isUnknown: boolean
  readonly details: readonly string[]
}

/** 文境界情報（UTF-16オフセット） */
export interface SentenceBoundary {
  readonly id: string
  readonly startUtf16: number
  readonly endUtf16: number
}

/** IPADIC品詞 → MorphToken.pos のマッピング */
function mapPos(details: readonly string[]): MorphToken['pos'] {
  const raw = details[0] ?? ''
  if (raw === '名詞') return 'noun'
  if (raw === '動詞') return 'verb'
  if (raw === '形容詞') return 'adjective'
  if (raw === '助詞') return 'particle'
  if (raw === '助動詞') return 'auxiliary'
  if (raw === '副詞') return 'adverb'
  if (raw === '接続詞') return 'conjunction'
  if (raw === '記号') return 'symbol'
  return 'other'
}

/**
 * トークンのUTF-16オフセットから所属する文IDを特定する。
 * バイナリサーチで効率的に探索。該当なしの場合は空文字列を返す。
 */
function findSentenceId(
  startUtf16: number,
  sentences: readonly SentenceBoundary[]
): string {
  let lo = 0
  let hi = sentences.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const s = sentences[mid]!
    if (startUtf16 >= s.startUtf16 && startUtf16 < s.endUtf16) {
      return s.id
    }
    if (startUtf16 < s.startUtf16) {
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }
  return ''
}

/**
 * Linderaトークン配列 → MorphToken配列。
 * 1つでも変換失敗すれば null を返す（all-or-nothing）。
 * sentenceId は sentences パラメータからバイナリサーチで特定する。
 */
export function convertLinderaTokens(
  tokens: readonly LinderaToken[],
  region: ProseRegion,
  offsetMap: Utf8OffsetMap,
  sentences: readonly SentenceBoundary[]
): readonly MorphToken[] | null {
  const result: MorphToken[] = []
  for (const token of tokens) {
    const span = offsetMap.mapToken(token.byteStart, token.byteEnd, token.surface, region.sourceStartUtf16)
    if (span === null) return null
    const details = token.details
    const sentenceId = findSentenceId(span.startUtf16, sentences)
    // validateMorphTokenSequence は sentenceId.length > 0 を要求する
    if (sentenceId.length === 0) return null
    const morph: MorphToken = Object.freeze({
      surface: token.surface,
      lemma: (details[6] && details[6] !== '*') ? details[6] : null,
      reading: (details[7] && details[7] !== '*') ? details[7] : null,
      pos: mapPos(details),
      posDetails: Object.freeze([
        details[1] ?? '',
        details[2] ?? '',
        details[3] ?? ''
      ]),
      conjugationType: (details[4] && details[4] !== '*') ? details[4] : null,
      conjugationForm: (details[5] && details[5] !== '*') ? details[5] : null,
      isUnknown: token.isUnknown,
      startUtf16: span.startUtf16,
      endUtf16: span.endUtf16,
      regionId: region.id,
      sentenceId,
      originalFeatures: Object.freeze([...details])
    })
    result.push(morph)
  }
  return Object.freeze(result)
}
