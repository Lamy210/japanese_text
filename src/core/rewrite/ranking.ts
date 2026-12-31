/**
 * 修正候補の評価スコア順ランキング。
 * 保護要素を失う候補を後ろへ回し、同点は元の候補順 (replacement 優先) を保つ。
 */
import {
  evaluateRewriteCandidate,
  type RewriteEvaluation,
  type RewriteEvaluationOptions
} from './evaluate'
import type { RefactorIntent } from '../refactor/types'

export interface RankedRewriteCandidate {
  readonly candidate: string
  /** fixCandidates の元の index。適用時はこの index を quickFixCandidate に渡す */
  readonly index: number
  readonly evaluation: RewriteEvaluation
  /** 候補の意図ラベル（生成器が提供する場合のみ） */
  readonly intent?: RefactorIntent
}

export interface RankRewriteOptions extends RewriteEvaluationOptions {
  /** 候補テキスト → 意図ラベルのマップ。fixCandidates() と同じ順序で渡す */
  readonly intentMap?: ReadonlyMap<string, RefactorIntent>
}

export function rankRewriteCandidates(
  original: string,
  candidates: readonly string[],
  options: RankRewriteOptions = {}
): RankedRewriteCandidate[] {
  return candidates
    .map((candidate, index) => ({
      candidate,
      index,
      evaluation: evaluateRewriteCandidate(original, candidate, options),
      intent: options.intentMap?.get(candidate)
    }))
    .sort((a, b) => b.evaluation.score - a.evaluation.score || a.index - b.index)
}
