/**
 * リファクタリング候補の型定義。
 *
 * CandidateGenerator が生成し、CandidateEvaluator で安全検証された候補を
 * Diagnostic.alternatives に統合するための共通インターフェース。
 * research doc §3.1 / OpenSpec enhance-paraphrase-generation に準拠。
 */

/** 候補の意図ラベル。UIでのフィルタ・ランキングに使用 */
export type RefactorIntent =
  | 'meaning-preserving' // 意味保持（言い換え）
  | 'shorter'            // 短く
  | 'plainer'            // 平易
  | 'logical'            // 論理構成（分割・箇条書き・結論先出し）
  | 'formal'             // 丁寧・フォーマル
  | 'visual'             // 視覚化（箇条書き・表）

/** 候補のスコープ。Evaluator の構造比較で参照 */
export type SpanScope = 'token' | 'phrase' | 'sentence' | 'paragraph'

/**
 * Generator が生成する生の候補。
 * Evaluator を通るまで Diagnostic に含めてはならない。
 */
export interface RefactorCandidate {
  /** 生成器の識別子 ('simple-ppdb' | 'redundancy' | 'nominalized-verb' | ...) */
  readonly generatorId: string
  /** 対応するルールID (例: 'wording/simple-ppdb') */
  readonly ruleId: string
  /** 置換対象の開始オフセット (UTF-16 code unit, 0-origin) */
  readonly start: number
  /** 置換対象の終了オフセット (exclusive) */
  readonly end: number
  /** 原文の該当範囲 */
  readonly original: string
  /** 置換後のテキスト */
  readonly replacement: string
  /** この候補の意図 */
  readonly intent: RefactorIntent
  /** 候補のスコープ */
  readonly spanScope: SpanScope
  /** 根拠となる証拠 (辞書の prob、ルールID 等) */
  readonly evidence?: readonly string[]
}

/**
 * Evaluator による検証済みの候補。
 * Diagnostic.alternatives に変換される最終形態。
 */
export interface EvaluatedCandidate {
  /** 元の候補 */
  readonly candidate: RefactorCandidate
  /** 判定結果 */
  readonly decision: 'pass' | 'warn' | 'reject'
  /** リスクレベル */
  readonly risk: 'low' | 'medium' | 'high'
  /** リスクの理由 (warn/reject の場合) */
  readonly riskReasons: readonly string[]
  /** 表層類似度 (0..1)。埋め込み未導入時も算出 */
  readonly semanticSimilarity: number | null
  /** ランキング用スコア (高いほど優先) */
  readonly score: number
  /** 既存の RewriteEvaluation との互換性のため保持 */
  readonly evaluation: import('../rewrite/evaluate').RewriteEvaluation
}

/** 意図ラベルの日本語表示名 */
export const INTENT_LABELS: Readonly<Record<RefactorIntent, string>> = {
  'meaning-preserving': '意味保持',
  'shorter': '短く',
  'plainer': '平易',
  'logical': '論理的',
  'formal': 'フォーマル',
  'visual': '視覚的'
} as const
