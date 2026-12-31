/**
 * 多次元の認知負荷分析 — SchneeWrite 発展版
 *
 * 文章から推定可能な「負荷因子」を 8 次元に分けて返す。
 * 認知負荷そのものを直接測定するものではなく、文章の特徴と既存の診断結果から
 * 推定したヒューリスティックである。単一の総合点だけで判断せず、
 * 「どの次元が高いか」「何が原因か」を説明できるようにする。
 */
import type { Diagnostic } from '../types'
import type { SentenceComplexity } from './sentence-complexity'
import { isJoyoKanji } from '../dictionary/joyo-kanji'

export type CognitiveDimensionId =
  | 'vocabulary'
  | 'grammar'
  | 'syntax'
  | 'memory-reference'
  | 'information-density'
  | 'logic'
  | 'context'
  | 'visual'

export type CognitiveLoadLevel = 'low' | 'medium' | 'high'

export interface CognitiveDriver {
  readonly label: string
  readonly detail: string
  readonly points: number
}

export interface CognitiveDimension {
  readonly id: CognitiveDimensionId
  readonly label: string
  /** 0〜100 の簡易スコア（高いほど負荷が大きい） */
  readonly score: number
  readonly level: CognitiveLoadLevel
  readonly drivers: readonly CognitiveDriver[]
}

export interface CognitiveLoadAnalysis {
  readonly dimensions: readonly CognitiveDimension[]
  /** 各次元スコアの単純平均（参考値。単独で良し悪しを決めない） */
  readonly averageScore: number
  /** 点数の高い次元トップ3 */
  readonly topDimensions: readonly CognitiveDimension[]
}

export interface CognitiveLoadInput {
  readonly text: string
  readonly sentences: readonly SentenceComplexity[]
  readonly diagnostics: readonly Diagnostic[]
}

const DIMENSION_LABELS: Record<CognitiveDimensionId, string> = {
  vocabulary: '語彙負荷',
  grammar: '文法負荷',
  syntax: '構文負荷',
  'memory-reference': '記憶・参照負荷',
  'information-density': '情報密度',
  logic: '論理負荷',
  context: '文脈負荷',
  visual: '視覚負荷'
}

/** 診断ルールID → 次元と加点の対応 */
const RULE_WEIGHTS: Readonly<Record<string, Partial<Record<CognitiveDimensionId, number>>>> = {
  'style/excessive-abbreviation': { vocabulary: 8, 'memory-reference': 4 },
  'wording/terminology': { vocabulary: 3, context: 3 },
  'style/nested-clause': { grammar: 8, logic: 6 },
  'wording/double-negative': { grammar: 6, logic: 4 },
  'wording/ra-nuki': { grammar: 3 },
  'wording/sa-ire': { grammar: 3 },
  'style/ambiguous-subject': { grammar: 5, context: 5 },
  'style/particle-no-chain': { grammar: 3 },
  'wording/particle-repetition-morph': { grammar: 6 },
  'style/noun-chain-morph': { grammar: 4, syntax: 3 },
  'style/max-kanji-continuous-length': { syntax: 4, vocabulary: 2 },
  'style/sentence-split': { syntax: 4, 'information-density': 3 },
  'style/missing-terminal-period': { syntax: 1 },
  'style/paragraph-density': { 'information-density': 8 },
  'style/paragraph-split': { 'information-density': 6 },
  'style/enumeration-list': { 'information-density': 4 },
  'style/duplicate-sentence': { 'information-density': 4, logic: 2 },
  'style/unresolved-reference': { 'memory-reference': 9, context: 4 },
  'style/weak-specification': { logic: 5, context: 4 },
  'style/unclear-requirement': { logic: 4, context: 5 },
  'style/consecutive-conjunction': { logic: 3 },
  'style/additive-conjunction-density': { logic: 3 },
  'style/mixed-conjunction-density': { logic: 3 },
  'style/mixed-tone': { context: 3 },
  'style/cross-paragraph-tone': { context: 3 },
  'style/reversed-date-range': { logic: 3 },
  'style/reversed-number-range': { logic: 3 },
  'markdown/heading-order': { visual: 5 },
  'markdown/duplicate-heading': { visual: 4 },
  'markdown/empty-heading': { visual: 3 },
  'markdown/table-columns': { visual: 4 },
  'markdown/empty-table-cell': { visual: 3 },
  'markdown/unclosed-code-fence': { visual: 5 },
  'markdown/empty-link-text': { visual: 3 },
  'markdown/unchecked-task-item': { visual: 2 }
}

const LEVEL_LABELS: Record<CognitiveLoadLevel, string> = {
  low: '低',
  medium: '中',
  high: '高'
}

export function cognitiveLoadLevelLabel(level: CognitiveLoadLevel): string {
  return LEVEL_LABELS[level]
}

export function clamp(points: number): number {
  return Math.max(0, Math.min(100, Math.round(points)))
}

export function levelOf(score: number): CognitiveLoadLevel {
  if (score >= 60) return 'high'
  if (score >= 30) return 'medium'
  return 'low'
}

/** コードブロックとインラインコードを除外した本文 */
function proseOnly(text: string): string {
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/~~~[\s\S]*?(?:~~~|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
}

function countMatches(text: string, pattern: RegExp): number {
  let count = 0
  const regex = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  while (regex.exec(text) !== null) count++
  return count
}

export function analyzeCognitiveLoad(input: CognitiveLoadInput): CognitiveLoadAnalysis {
  const { text, sentences, diagnostics } = input
  const prose = proseOnly(text)
  const points: Record<CognitiveDimensionId, number> = {
    vocabulary: 0,
    grammar: 0,
    syntax: 0,
    'memory-reference': 0,
    'information-density': 0,
    logic: 0,
    context: 0,
    visual: 0
  }
  const drivers: Record<CognitiveDimensionId, CognitiveDriver[]> = {
    vocabulary: [],
    grammar: [],
    syntax: [],
    'memory-reference': [],
    'information-density': [],
    logic: [],
    context: [],
    visual: []
  }

  const add = (id: CognitiveDimensionId, label: string, detail: string, value: number): void => {
    if (value <= 0) return
    points[id] += value
    drivers[id].push({ label, detail, points: value })
  }

  // --- 語彙負荷: 常用漢字外・長いカタカナ語 ---
  let nonJoyo = 0
  let katakanaRun = 0
  const longKatakana: string[] = []
  for (const ch of prose) {
    if (/[\u30a0-\u30ffー]/.test(ch)) {
      katakanaRun++
    } else {
      if (katakanaRun >= 5) longKatakana.push('カタカナ語')
      katakanaRun = 0
    }
    if (/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(ch) && !isJoyoKanji(ch)) nonJoyo++
  }
  if (katakanaRun >= 5) longKatakana.push('カタカナ語')
  if (nonJoyo > 0) add('vocabulary', '常用漢字外の漢字', `${nonJoyo}文字`, Math.min(30, nonJoyo * 4))
  if (longKatakana.length > 0) {
    add('vocabulary', '長いカタカナ語', `${longKatakana.length}語（5文字以上）`, Math.min(20, longKatakana.length * 3))
  }

  // --- 構文・情報密度: 文の複雑度 ---
  if (sentences.length > 0) {
    const avgScore = sentences.reduce((sum, s) => sum + s.score, 0) / sentences.length
    const avgLength = sentences.reduce((sum, s) => sum + s.factors.length, 0) / sentences.length
    const avgClause = sentences.reduce((sum, s) => sum + s.factors.clauseCount, 0) / sentences.length
    const avgComma = sentences.reduce((sum, s) => sum + s.factors.commaCount, 0) / sentences.length
    const longCount = sentences.filter((s) => s.factors.length >= 60).length
    add('syntax', '平均複雑度スコア', `${avgScore.toFixed(1)} / 10`, Math.min(50, avgScore * 7))
    if (longCount > 0) add('syntax', '60文字以上の長い文', `${longCount}文`, Math.min(25, longCount * 5))
    add('information-density', '平均文長', `${avgLength.toFixed(1)}文字`, Math.min(25, avgLength * 0.5))
    add('information-density', '平均読点数', `${avgComma.toFixed(1)}個`, Math.min(15, avgComma * 4))
    add('grammar', '平均節数', `${avgClause.toFixed(1)}個`, Math.min(25, avgClause * 8))
  }

  // --- 指示語（文脈・記憶負荷の補助指標） ---
  const demonstratives = countMatches(prose, /(?:これ|それ|あれ|この|その|あの)/g)
  if (demonstratives >= 4) {
    const value = Math.min(15, (demonstratives - 3) * 3)
    add('memory-reference', '指示語の多用', `指示語 ${demonstratives}回`, value)
    add('context', '指示語の多用', `指示語 ${demonstratives}回`, Math.round(value * 0.6))
  }

  // --- 診断由来の加点（同じルールは件数でまとめる） ---
  const diagnosticCounts = new Map<string, { count: number; firstLine: number }>()
  for (const diagnostic of diagnostics) {
    if (RULE_WEIGHTS[diagnostic.ruleId] === undefined) continue
    const current = diagnosticCounts.get(diagnostic.ruleId)
    if (current === undefined) {
      diagnosticCounts.set(diagnostic.ruleId, { count: 1, firstLine: diagnostic.line })
    } else {
      current.count++
    }
  }
  for (const [ruleId, { count, firstLine }] of diagnosticCounts) {
    const weights = RULE_WEIGHTS[ruleId]!
    for (const [dimension, weight] of Object.entries(weights) as Array<[CognitiveDimensionId, number]>) {
      if (weight === undefined || weight <= 0) continue
      add(dimension, '診断', `${ruleId} ×${count}（${firstLine}行目）`, weight * count)
    }
  }

  const dimensions: CognitiveDimension[] = (
    Object.keys(DIMENSION_LABELS) as CognitiveDimensionId[]
  ).map((id) => {
    const score = clamp(points[id])
    const sortedDrivers = [...drivers[id]].sort((a, b) => b.points - a.points)
    return {
      id,
      label: DIMENSION_LABELS[id],
      score,
      level: levelOf(score),
      drivers: sortedDrivers
    }
  })

  const averageScore =
    dimensions.length === 0
      ? 0
      : Math.round(dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length)
  const topDimensions = [...dimensions].sort((a, b) => b.score - a.score).slice(0, 3)

  return { dimensions, averageScore, topDimensions }
}
