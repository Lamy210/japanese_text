/**
 * 段落類似度の軽量指標 — 談話解析 Phase 1
 *
 * MorphToken 列から段落ごとの内容語（名詞・動詞・形容詞）の lemma 集合を作り、
 * 隣接段落間の Jaccard 類似度を計算する。係り受け解析なしの表層ヒューリスティック
 * のため、精度は限定的。話題急転（CT-06）や重複説明の確認候補として使う。
 */
import type { MorphToken } from '../nlp/types'

export const PARAGRAPH_SIMILARITY_LOW_THRESHOLD = 0.05
export const PARAGRAPH_SIMILARITY_HIGH_THRESHOLD = 0.6
export const MIN_CONTENT_WORDS = 3

export type ParagraphSimilarityLevel = 'abrupt' | 'normal' | 'repetitive'

export interface ParagraphSimilarity {
  readonly leftParagraphIndex: number
  readonly rightParagraphIndex: number
  readonly leftRegionId: string
  readonly rightRegionId: string
  readonly leftStartUtf16: number
  readonly rightEndUtf16: number
  readonly jaccard: number
  readonly sharedLemmas: readonly string[]
  readonly leftContentCount: number
  readonly rightContentCount: number
  readonly level: ParagraphSimilarityLevel
}

export interface ParagraphSimilaritySummary {
  readonly pairs: readonly ParagraphSimilarity[]
  readonly abruptCount: number
  readonly repetitiveCount: number
  /** 話題急転が疑われるペアの最小類似度（急転の度合いの指標） */
  readonly minAbruptJaccard: number | null
  /** 重複が疑われるペアの最大類似度（重複の度合いの指標） */
  readonly maxRepetitiveJaccard: number | null
}

const CONTENT_POS = new Set<MorphToken['pos']>(['noun', 'verb', 'adjective'])

function isContentToken(token: MorphToken): boolean {
  if (!CONTENT_POS.has(token.pos)) return false
  if (token.isUnknown) return false
  if (token.lemma === null || token.lemma.length === 0) return false
  // 1文字の lemma は助詞的な名詞や記号的動詞を含みやすいため除外
  if (token.lemma.length < 2) return false
  // 非自立・代名詞・接尾は内容語から除外
  for (const detail of token.posDetails) {
    if (detail === '非自立' || detail === '代名詞' || detail === '接尾') return false
  }
  return true
}

interface ParagraphTokens {
  readonly regionId: string
  readonly startUtf16: number
  readonly endUtf16: number
  readonly lemmas: readonly string[]
}

function groupByParagraph(tokens: readonly MorphToken[]): ParagraphTokens[] {
  const paragraphs: ParagraphTokens[] = []
  let current: {
    regionId: string
    startUtf16: number
    endUtf16: number
    lemmas: string[]
  } | null = null

  for (const token of tokens) {
    if (current === null || current.regionId !== token.regionId) {
      if (current !== null) {
        paragraphs.push({
          regionId: current.regionId,
          startUtf16: current.startUtf16,
          endUtf16: current.endUtf16,
          lemmas: current.lemmas
        })
      }
      current = {
        regionId: token.regionId,
        startUtf16: token.startUtf16,
        endUtf16: token.endUtf16,
        lemmas: []
      }
    } else {
      current.endUtf16 = token.endUtf16
    }
    if (isContentToken(token)) {
      current.lemmas.push(token.lemma!)
    }
  }
  if (current !== null) {
    paragraphs.push({
      regionId: current.regionId,
      startUtf16: current.startUtf16,
      endUtf16: current.endUtf16,
      lemmas: current.lemmas
    })
  }
  return paragraphs
}

function jaccard(
  left: readonly string[],
  right: readonly string[]
): { jaccard: number; shared: string[] } {
  if (left.length === 0 || right.length === 0) return { jaccard: 0, shared: [] }
  const leftSet = new Set(left)
  const rightSet = new Set(right)
  const shared: string[] = []
  for (const lemma of leftSet) {
    if (rightSet.has(lemma)) shared.push(lemma)
  }
  const unionSize = new Set([...leftSet, ...rightSet]).size
  return {
    jaccard: unionSize === 0 ? 0 : shared.length / unionSize,
    shared
  }
}

function classify(
  jaccardScore: number,
  leftCount: number,
  rightCount: number
): ParagraphSimilarityLevel {
  // どちらかの段落が極端に短い場合は判定不能
  if (leftCount < MIN_CONTENT_WORDS || rightCount < MIN_CONTENT_WORDS) return 'normal'
  if (jaccardScore < PARAGRAPH_SIMILARITY_LOW_THRESHOLD) return 'abrupt'
  if (jaccardScore > PARAGRAPH_SIMILARITY_HIGH_THRESHOLD) return 'repetitive'
  return 'normal'
}

/**
 * 隣接段落間の Jaccard 類似度を計算する。トークンが空なら空の結果を返す。
 * 同じ regionId を持つトークン列を一つの段落として扱う。
 */
export function computeParagraphSimilarity(
  tokens: readonly MorphToken[]
): ParagraphSimilaritySummary {
  const paragraphs = groupByParagraph(tokens)
  const pairs: ParagraphSimilarity[] = []
  let abruptCount = 0
  let repetitiveCount = 0
  let minAbruptJaccard: number | null = null
  let maxRepetitiveJaccard: number | null = null

  for (let i = 0; i < paragraphs.length - 1; i++) {
    const left = paragraphs[i]!
    const right = paragraphs[i + 1]!
    const { jaccard: score, shared } = jaccard(left.lemmas, right.lemmas)
    const level = classify(score, left.lemmas.length, right.lemmas.length)
    if (level === 'abrupt') {
      abruptCount++
      minAbruptJaccard = minAbruptJaccard === null ? score : Math.min(minAbruptJaccard, score)
    } else if (level === 'repetitive') {
      repetitiveCount++
      maxRepetitiveJaccard =
        maxRepetitiveJaccard === null ? score : Math.max(maxRepetitiveJaccard, score)
    }
    pairs.push({
      leftParagraphIndex: i,
      rightParagraphIndex: i + 1,
      leftRegionId: left.regionId,
      rightRegionId: right.regionId,
      leftStartUtf16: left.startUtf16,
      rightEndUtf16: right.endUtf16,
      jaccard: score,
      sharedLemmas: shared.sort(),
      leftContentCount: left.lemmas.length,
      rightContentCount: right.lemmas.length,
      level
    })
  }

  return {
    pairs,
    abruptCount,
    repetitiveCount,
    minAbruptJaccard,
    maxRepetitiveJaccard
  }
}
