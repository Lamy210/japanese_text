/**
 * 構文可視化の型定義。
 *
 * SyntaxProvider が返す構文ビューの共通インターフェース。
 * SimpleSyntaxProvider（フォールバック）と SasaraSyntaxProvider（optional）
 * の両方がこの型を返す。
 *
 * research doc §5 / OpenSpec implement-syntax-visualization に準拠。
 */
import type { MorphToken } from '../nlp/types'

/** 節（clause）の情報 */
export interface ClauseInfo {
  /** 節の開始オフセット (UTF-16 code unit, 0-origin) */
  readonly start: number
  /** 節の終了オフセット (exclusive) */
  readonly end: number
  /** 節の表層テキスト */
  readonly text: string
  /** 節の種類 */
  readonly type: 'main' | 'subordinate' | 'conditional' | 'relative'
}

/** 条件節の情報 */
export interface ConditionInfo {
  /** 条件表現の開始オフセット */
  readonly start: number
  /** 条件表現の終了オフセット */
  readonly end: number
  /** 条件表現のテキスト（例: "もし〜なら", "〜の場合"） */
  readonly text: string
  /** 条件の種類 */
  readonly kind: 'if' | 'unless' | 'when' | 'while' | 'because' | 'although'
}

/** 主語候補の情報 */
export interface SubjectCandidate {
  /** 主語候補の開始オフセット */
  readonly start: number
  /** 主語候補の終了オフセット */
  readonly end: number
  /** 主語候補のテキスト */
  readonly text: string
  /** 信頼度スコア (0..1)。SimpleSyntaxProvider は 0.5 固定 */
  readonly confidence: number
}

/**
 * 構文ビュー。
 *
 * 選択された文の構文情報を表す。UI パネルはこのデータをカード表示する。
 * Provider が解析不能な場合は null を返し、UI は簡易表示または非表示にする。
 */
export interface SyntaxView {
  /** 対象文の開始オフセット */
  readonly sentenceStart: number
  /** 対象文の終了オフセット */
  readonly sentenceEnd: number
  /** 節のリスト（出現順） */
  readonly clauses: readonly ClauseInfo[]
  /** 条件節のリスト */
  readonly conditions: readonly ConditionInfo[]
  /** 主語候補のリスト */
  readonly subjectCandidates: readonly SubjectCandidate[]
  /** 解析に使用した Provider の識別子 */
  readonly providerId: string
}

/**
 * 構文プロバイダのインターフェース。
 *
 * SimpleSyntaxProvider と SasaraSyntaxProvider が実装する。
 * load() は非同期で、初期化失敗時は isAvailable() が false を返す。
 */
export interface SyntaxProvider {
  /** プロバイダの識別子 ('simple' | 'sasara') */
  readonly id: string
  /** プロバイダが利用可能かどうか */
  isAvailable(): boolean
  /**
   * 指定された文の構文情報を取得する。
   *
   * @param text - 文のテキスト
   * @param sentenceStart - 文書全体における文の開始オフセット
   * @param sentenceEnd - 文書全体における文の終了オフセット
   * @param tokens - 形態素トークン配列（オプション）。SasaraSyntaxProvider が使用
   * @returns 構文情報。解析不能な場合は null
   */
  analyze(
    text: string,
    sentenceStart: number,
    sentenceEnd: number,
    tokens?: readonly MorphToken[]
  ): SyntaxView | null
}
