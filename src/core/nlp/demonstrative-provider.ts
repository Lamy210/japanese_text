/**
 * NLP Provider: 指示語候補 (Demonstrative Reference) — 仕様書 §41 (NLP Provider)
 *
 * CT-01: 指示語の参照先不明・遠距離
 * CT-03: 指示語の多用・連続
 *
 * 形態素解析の品詞情報を使用しますが、係り受け解析は使用しないため、
 * 精度は限定的です。
 */

import type { MorphToken } from './types'
import type { RawDiagnostic } from '../types'

export const DEMONSTRATIVE_REFERENCE_RULE_ID = 'wording/demonstrative-reference'
export const DEMONSTRATIVE_DENSITY_RULE_ID = 'wording/demonstrative-density'

interface DemonstrativeDiagnostic extends RawDiagnostic {
  id: string
}

/** 指示語 (連体詞・代名詞) */
const DEMONSTRATIVE_WORDS = new Set([
  // 連体詞
  'この', 'その', 'あの', 'どの',
  'こんな', 'そんな', 'あんな', 'どんな',
  'こう', 'そう', 'ああ', 'どう',
  'こういう', 'そういう', 'ああいう', 'どういう',
  'このような', 'そのような', 'あのような', 'どのような',
  // 代名詞
  'これ', 'それ', 'あれ', 'どれ',
  'ここ', 'そこ', 'あそこ', 'どこ',
  'こちら', 'そちら', 'あちら', 'どちら',
  'こいつ', 'そいつ', 'あいつ', 'どいつ',
  'これら', 'それら', 'あれら'
])

/** 指示語の系列 (ko/so/a/do) */
type DemonstrativeSeries = 'ko' | 'so' | 'a' | 'do'

function getDemonstrativeSeries(surface: string): DemonstrativeSeries | null {
  if (surface.startsWith('こ') || surface.startsWith('コ')) return 'ko'
  if (surface.startsWith('そ') || surface.startsWith('ソ')) return 'so'
  if (surface.startsWith('あ') || surface.startsWith('ア')) return 'a'
  if (surface.startsWith('ど') || surface.startsWith('ド')) return 'do'
  return null
}

function isDemonstrative(token: MorphToken): boolean {
  if (token.isUnknown) return false
  if (!DEMONSTRATIVE_WORDS.has(token.surface)) return false
  // Lindera では連体詞・代名詞は posDetails に含まれる
  if (token.posDetails.includes('連体詞')) return true
  if (token.posDetails.includes('代名詞')) return true
  // フォールバック: 品詞が other で指示語リストに含まれる場合
  if (token.pos === 'other' || token.pos === 'noun') return true
  return false
}

/** 名詞 (参照候補) */
function isNounCandidate(token: MorphToken): boolean {
  if (token.pos !== 'noun') return false
  if (token.isUnknown) return false
  if (token.posDetails.some(detail => ['代名詞', '非自立', '接尾'].includes(detail))) return false
  if (token.lemma.length < 2) return false
  return true
}

/** 段落 (regionId) ごとにトークンをグループ化 */
function groupByParagraph(tokens: readonly MorphToken[]): Map<string, MorphToken[]> {
  const groups = new Map<string, MorphToken[]>()
  for (const token of tokens) {
    const regionId = token.regionId
    if (!groups.has(regionId)) {
      groups.set(regionId, [])
    }
    groups.get(regionId)!.push(token)
  }
  return groups
}

/** 文境界を取得 */
function findSentenceBoundaries(tokens: readonly MorphToken[]): Array<{ start: number; end: number; tokens: MorphToken[] }> {
  const sentences: Array<{ start: number; end: number; tokens: MorphToken[] }> = []
  let current: MorphToken[] = []

  for (const token of tokens) {
    current.push(token)
    if (token.pos === 'symbol' && (token.surface === '。' || token.surface === '．')) {
      sentences.push({
        start: current[0].startUtf16,
        end: token.endUtf16,
        tokens: current
      })
      current = []
    }
  }

  if (current.length > 0) {
    sentences.push({
      start: current[0].startUtf16,
      end: current[current.length - 1].endUtf16,
      tokens: current
    })
  }

  return sentences
}

/**
 * CT-01: 指示語の参照先不明・遠距離
 *
 * 指示語について、同じ段落内で前方に名詞候補を検索します。
 * 候補が複数の場合、または距離が閾値を超える場合に info で提示します。
 * 候補が一意の場合は提示しません (優先度 #8)。
 */
const MAX_DISTANCE_TOKENS = 20 // 20トークン以上離れていると「遠距離」

export function findDemonstrativeReferenceCandidates(
  tokens: readonly MorphToken[]
): DemonstrativeDiagnostic[] {
  const diagnostics: DemonstrativeDiagnostic[] = []
  const paragraphs = groupByParagraph(tokens)

  for (const [regionId, paragraphTokens] of paragraphs) {
    const sentences = findSentenceBoundaries(paragraphTokens)

    for (let sentenceIndex = 0; sentenceIndex < sentences.length; sentenceIndex++) {
      const sentence = sentences[sentenceIndex]
      
      for (let i = 0; i < sentence.tokens.length; i++) {
        const token = sentence.tokens[i]
        if (!isDemonstrative(token)) continue

        // 同じ文内で前方の名詞候補を検索
        const candidates: MorphToken[] = []
        for (let j = i - 1; j >= 0; j--) {
          const prev = sentence.tokens[j]
          if (isNounCandidate(prev)) {
            candidates.push(prev)
          }
        }

        // 同じ段落内で前の文からも検索 (距離が近い場合)
        if (sentenceIndex > 0 && candidates.length === 0) {
          const prevSentence = sentences[sentenceIndex - 1]
          if (prevSentence !== undefined) {
            for (let j = prevSentence.tokens.length - 1; j >= 0; j--) {
              const prev = prevSentence.tokens[j]
              if (prev !== undefined && isNounCandidate(prev)) {
                candidates.push(prev)
              }
            }
          }
        }

        // 候補が複数の場合のみ提示
        if (candidates.length >= 2) {
          const distance = i > 0 ? i : 0
          const distanceNote = distance > MAX_DISTANCE_TOKENS ? ' (遠距離)' : ''
          
          diagnostics.push({
            id: `${DEMONSTRATIVE_REFERENCE_RULE_ID}@${token.startUtf16}-${token.endUtf16}-${regionId}`,
            ruleId: DEMONSTRATIVE_REFERENCE_RULE_ID,
            severity: 'info',
            message: `指示語「${token.surface}」の参照候補が複数あります (${candidates.length}件)${distanceNote}。係り受け解析を用いない表層ヒューリスティックのため、精度は限定的です。`,
            start: token.startUtf16,
            end: token.endUtf16,
            fixKind: 'none'
          })
        }
      }
    }
  }

  return diagnostics
}

/**
 * CT-03: 指示語の多用・連続
 *
 * 段落単位の指示語密度を検査します。
 * 同じ段落内で複数の指示語系列 (ko/so/a) が共起する場合、
 * または指示語が閾値以上に密集している場合に info で提示します。
 */
const MAX_DENSITY_THRESHOLD = 3 // 段落内に3個以上の指示語で検出
const MAX_CO_OCCURRENCE_SERIES = 2 // 2系列以上の共起で検出

export function findDemonstrativeDensityCandidates(
  tokens: readonly MorphToken[]
): DemonstrativeDiagnostic[] {
  const diagnostics: DemonstrativeDiagnostic[] = []
  const paragraphs = groupByParagraph(tokens)

  for (const [regionId, paragraphTokens] of paragraphs) {
    const demonstratives: MorphToken[] = []
    const seriesSet = new Set<DemonstrativeSeries>()

    for (const token of paragraphTokens) {
      if (isDemonstrative(token)) {
        demonstratives.push(token)
        const series = getDemonstrativeSeries(token.surface)
        if (series !== null) {
          seriesSet.add(series)
        }
      }
    }

    // 指示語が閾値以上
    if (demonstratives.length >= MAX_DENSITY_THRESHOLD) {
      const first = demonstratives[0]
      const last = demonstratives[demonstratives.length - 1]
      
      diagnostics.push({
        id: `${DEMONSTRATIVE_DENSITY_RULE_ID}@${first.startUtf16}-${last.endUtf16}-${regionId}`,
        ruleId: DEMONSTRATIVE_DENSITY_RULE_ID,
        severity: 'info',
        message: `この段落には指示語が${demonstratives.length}個含まれています。具体的な名詞への置き換えを検討してください。係り受け解析を用いない表層ヒューリスティックのため、精度は限定的です。`,
        start: first.startUtf16,
        end: last.endUtf16,
        fixKind: 'none'
      })
    }

    // 複数系列の共起
    if (seriesSet.size >= MAX_CO_OCCURRENCE_SERIES && demonstratives.length >= 2) {
      const first = demonstratives[0]
      const last = demonstratives[demonstratives.length - 1]
      const seriesList = Array.from(seriesSet).join(', ')
      
      diagnostics.push({
        id: `${DEMONSTRATIVE_DENSITY_RULE_ID}-cooccur@${first.startUtf16}-${last.endUtf16}-${regionId}`,
        ruleId: DEMONSTRATIVE_DENSITY_RULE_ID,
        severity: 'info',
        message: `この段落には複数の指示語系列 (${seriesList}) が含まれています。参照先が曖昧になる可能性があります。係り受け解析を用いない表層ヒューリスティックのため、精度は限定的です。`,
        start: first.startUtf16,
        end: last.endUtf16,
        fixKind: 'none'
      })
    }
  }

  return diagnostics
}
