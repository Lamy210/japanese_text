/**
 * Evaluation of the authored rewrite-candidate safety regression corpus.
 * Exercises rule-based protection checks and the optional semantic evaluator
 * hook. It is not an accuracy estimate for real candidate generators.
 */
import {
  evaluateRewriteCandidate,
  type RewriteCheckStatus,
  type RewriteStatus,
  type SemanticSimilarityEvaluator
} from '../../src/core/rewrite/evaluate'

export type RewriteSemanticFixture = {
  score?: number
  modelId?: string
  license?: string
  throws?: boolean
}

export type RewriteCandidateCase = {
  id: string
  ruleId: string
  original: string
  candidate: string
  expectedStatus: RewriteStatus
  expectedReasonIncludes?: readonly string[]
  expectedCheckStatuses?: Readonly<Record<string, RewriteCheckStatus>>
  semantic?: RewriteSemanticFixture
}

export type RewriteCheckMismatch = {
  id: string
  expected: RewriteCheckStatus
  actual: RewriteCheckStatus | 'missing'
}

export type RewriteCaseMismatch = {
  id: string
  expectedStatus: RewriteStatus
  actualStatus: RewriteStatus
  missingReasons: string[]
  checkMismatches: RewriteCheckMismatch[]
}

export type RewriteQualitySummary = {
  cases: number
  statusCounts: Record<RewriteStatus, number>
  mismatches: RewriteCaseMismatch[]
}

function fixtureEvaluator(spec: RewriteSemanticFixture | undefined): SemanticSimilarityEvaluator | undefined {
  if (spec === undefined) return undefined
  return {
    evaluate: () => {
      if (spec.throws) throw new Error('fixture semantic evaluator failure')
      return {
        score: spec.score ?? 1,
        modelId: spec.modelId ?? 'fixture-embed',
        license: spec.license ?? 'MIT'
      }
    }
  }
}

export function evaluateRewriteCandidates(cases: readonly RewriteCandidateCase[]): RewriteQualitySummary {
  const statusCounts: Record<RewriteStatus, number> = { pass: 0, warn: 0, reject: 0 }
  const mismatches: RewriteCaseMismatch[] = []

  for (const sample of cases) {
    const evaluation = evaluateRewriteCandidate(sample.original, sample.candidate, {
      ruleId: sample.ruleId,
      semanticEvaluator: fixtureEvaluator(sample.semantic)
    })
    statusCounts[evaluation.status]++
    const missingReasons = (sample.expectedReasonIncludes ?? []).filter(
      (expected) => !evaluation.reasons.some((reason) => reason.includes(expected))
    )
    const checkMismatches: RewriteCheckMismatch[] = []
    for (const [id, expected] of Object.entries(sample.expectedCheckStatuses ?? {})) {
      const actual = evaluation.checks.find((check) => check.id === id)?.status ?? 'missing'
      if (actual !== expected) checkMismatches.push({ id, expected, actual })
    }
    if (evaluation.status !== sample.expectedStatus || missingReasons.length > 0 || checkMismatches.length > 0) {
      mismatches.push({
        id: sample.id,
        expectedStatus: sample.expectedStatus,
        actualStatus: evaluation.status,
        missingReasons,
        checkMismatches
      })
    }
  }

  return { cases: cases.length, statusCounts, mismatches }
}
