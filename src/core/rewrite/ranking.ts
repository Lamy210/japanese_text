/**
 * 修正候補の評価スコア順ランキング。
 * 保護要素を失う候補を後ろへ回し、同点は元の候補順 (replacement 優先) を保つ。
 */
import {
  evaluateRewriteCandidate,
  type RewriteEvaluation,
  type RewriteEvaluationOptions
} from './evaluate'

export interface RankedRewriteCandidate {
  readonly candidate: string
  /** fixCandidates の元の index。適用時はこの index を quickFixCandidate に渡す */
  readonly index: number
  readonly evaluation: RewriteEvaluation
}

export function rankRewriteCandidates(
  original: string,
  candidates: readonly string[],
  options: RewriteEvaluationOptions = {}
): RankedRewriteCandidate[] {
  return candidates
    .map((candidate, index) => ({
      candidate,
      index,
      evaluation: evaluateRewriteCandidate(original, candidate, options)
    }))
    .sort((a, b) => b.evaluation.score - a.evaluation.score || a.index - b.index)
}
