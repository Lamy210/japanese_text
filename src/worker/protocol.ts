/**
 * Worker通信プロトコル — 仕様書 §24 (Document Revision必須)
 *
 * Main Thread ↔ Analysis Worker 間のすべての通信はrevisionを必須とする。
 * 100, 101 の結果が後から返ってきてもUIへ適用しない (最新revisionのみ表示)。
 */

import type { AppConfig } from '../core/config/schema'
import type { Diagnostic, DocumentType, RuleError, RuleTier } from '../core/types'

export type LintTier = RuleTier

export interface LintRequest {
  type: 'lint'
  revision: number
  text: string
  config: AppConfig
  docType: DocumentType
  tiers: LintTier[]
}

/** Best-effort cancellation for an obsolete interactive request. Shadow (negative) revisions are ignored. */
export interface LintCancelRequest {
  type: 'cancel'
  revision: number
}

export interface LintTierResult {
  type: 'result'
  revision: number
  tier: LintTier
  diagnostics: Diagnostic[]
  ruleErrors: RuleError[]
  durationMs: number
}

export interface LintErrorMessage {
  type: 'error'
  revision: number
  tier: LintTier
  message: string
}

/** Terminal response for obsolete interactive tier work (not an empty result). */
export interface LintTierSkipped {
  type: 'skipped'
  revision: number
  tier: LintTier
  reason: 'superseded'
}

export interface WorkerReadyMessage {
  type: 'ready'
  segmenterAvailable: boolean
}

export type WorkerRequest = LintRequest | LintCancelRequest
export type WorkerResponse = LintTierResult | LintTierSkipped | LintErrorMessage | WorkerReadyMessage
