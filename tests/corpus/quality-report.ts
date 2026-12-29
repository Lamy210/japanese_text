/**
 * Reusable quality report builder shared by corpus tests and the benchmark CLI.
 * All numbers describe authored synthetic fixtures or normal-text regression
 * fixtures; they are NOT real-world accuracy estimates.
 */
import { createDefaultConfig } from '../../src/core/config/validate'
import { runOwnRules } from '../../src/core/engine/engine'
import type { RuleTier } from '../../src/core/types'
import { runSingleRule, testConfig } from '../helpers'
import { summarizeQuality, type QualityRow, type QualitySummary } from './quality-summary'
import {
  evaluateRewriteCandidates,
  type RewriteCandidateCase,
  type RewriteQualitySummary
} from './rewrite-quality'
import type { Metrics, SpanLabel } from './scorer'

export type QualitySample = {
  id: string
  ruleId: string
  genre: string
  group: string
  split: 'development' | 'holdout'
  text: string
  expected: readonly { surface: string; occurrence: number }[]
  note?: string
}

export type NormalTextSample = {
  id: string
  genre: string
  group: string
  text: string
}

export type NormalTextDiagnostic = {
  id: string
  tier: RuleTier
  ruleId: string
  start: number
  end: number
  slice: string
  message: string
}

export type QualityMismatch = {
  id: string
  ruleId: string
  gold: SpanLabel[]
  predicted: SpanLabel[]
}

export type EnvironmentInfo = {
  runtime: string
  platform: string
  architecture: string
}

export type QualityReportInput = {
  quality: {
    sha256: string
    schemaVersion: number
    cases: readonly QualitySample[]
  }
  normalText: {
    sha256: string
    schemaVersion: number
    cases: readonly NormalTextSample[]
  }
  rewrite: {
    sha256: string
    schemaVersion: number
    cases: readonly RewriteCandidateCase[]
  }
  metadata: {
    generatedAt: string
    commit: string | null
    environment: EnvironmentInfo
  }
}

export type NormalTextEvaluation = {
  cases: number
  genres: string[]
  falseAlarmCases: number
  falseAlarmRate: number | null
  diagnostics: NormalTextDiagnostic[]
}

export type NormalTextSummary = NormalTextEvaluation & {
  corpusId: 'normal-text-v1'
  corpusSchemaVersion: number
  corpusSha256: string
}

export type QualityReport = {
  schemaVersion: 1
  generatedAt: string
  commit: string | null
  environment: EnvironmentInfo
  scope: string
  quality: {
    corpusId: 'japanese-quality-v2'
    corpusSchemaVersion: number
    corpusSha256: string
    summary: QualitySummary
    mismatches: QualityMismatch[]
  }
  normalText: NormalTextSummary
  rewrite: {
    corpusId: 'rewrite-candidates-v1'
    corpusSchemaVersion: number
    corpusSha256: string
    summary: RewriteQualitySummary
  }
}

const TIERS: readonly RuleTier[] = ['fast', 'deep', 'idle']

export function nthOffset(text: string, surface: string, occurrence: number): number {
  if (surface.length === 0 || !Number.isSafeInteger(occurrence) || occurrence < 1) {
    throw new Error('Invalid gold annotation')
  }
  let offset = 0
  let location = -1
  for (let i = 0; i < occurrence; i++) {
    location = text.indexOf(surface, offset)
    if (location < 0) throw new Error(`Missing annotation for ${surface} #${occurrence}`)
    offset = location + surface.length
  }
  return location
}

export function goldSpans(sample: QualitySample): SpanLabel[] {
  return sample.expected.map(({ surface, occurrence }) => {
    const start = nthOffset(sample.text, surface, occurrence)
    return { ruleId: sample.ruleId, start, end: start + surface.length }
  })
}

export function predictSpans(sample: QualitySample): SpanLabel[] {
  return runSingleRule(sample.ruleId, sample.text, testConfig()).map(({ ruleId, start, end }) => ({
    ruleId,
    start,
    end
  }))
}

export function sortSpans(spans: readonly SpanLabel[]): SpanLabel[] {
  return [...spans].sort((a, b) =>
    a.start - b.start || a.end - b.end || a.ruleId.localeCompare(b.ruleId)
  )
}

export function analyzeQualitySamples(samples: readonly QualitySample[]): {
  rows: QualityRow[]
  mismatches: QualityMismatch[]
} {
  const rows: QualityRow[] = []
  const mismatches: QualityMismatch[] = []
  for (const sample of samples) {
    const gold = goldSpans(sample)
    const predicted = predictSpans(sample)
    const goldJson = JSON.stringify(sortSpans(gold))
    const predictedJson = JSON.stringify(sortSpans(predicted))
    if (goldJson !== predictedJson) {
      mismatches.push({ id: sample.id, ruleId: sample.ruleId, gold, predicted })
    }
    rows.push({
      ruleId: sample.ruleId,
      genre: sample.genre,
      group: sample.group,
      split: sample.split,
      gold,
      predicted
    })
  }
  return { rows, mismatches }
}

export function evaluateNormalText(cases: readonly NormalTextSample[]): NormalTextEvaluation {
  const config = createDefaultConfig()
  const diagnostics: NormalTextDiagnostic[] = []
  for (const sample of cases) {
    for (const tier of TIERS) {
      for (const diagnostic of runOwnRules(sample.text, config, tier, 'markdown').diagnostics) {
        diagnostics.push({
          id: sample.id,
          tier,
          ruleId: diagnostic.ruleId,
          start: diagnostic.start,
          end: diagnostic.end,
          slice: sample.text.slice(diagnostic.start, diagnostic.end),
          message: diagnostic.message
        })
      }
    }
  }
  const falseAlarmCases = new Set(diagnostics.map((diagnostic) => diagnostic.id)).size
  return {
    cases: cases.length,
    genres: [...new Set(cases.map((sample) => sample.genre))].sort(),
    falseAlarmCases,
    falseAlarmRate: cases.length > 0 ? falseAlarmCases / cases.length : null,
    diagnostics
  }
}

export function buildQualityReport(input: QualityReportInput): QualityReport {
  const { rows, mismatches } = analyzeQualitySamples(input.quality.cases)
  const summary = summarizeQuality(rows)
  const normalText: NormalTextSummary = {
    corpusId: 'normal-text-v1',
    corpusSchemaVersion: input.normalText.schemaVersion,
    corpusSha256: input.normalText.sha256,
    ...evaluateNormalText(input.normalText.cases)
  }
  return {
    schemaVersion: 1,
    generatedAt: input.metadata.generatedAt,
    commit: input.metadata.commit,
    environment: input.metadata.environment,
    scope:
      'Authored synthetic exact-span fixture (japanese-quality-v2), authored normal-text regression fixture (normal-text-v1) and authored rewrite-candidate safety fixture (rewrite-candidates-v1). NOT real-world accuracy. Excludes parser-free textlint adapters, NLP providers, browser latency and user documents.',
    quality: {
      corpusId: 'japanese-quality-v2',
      corpusSchemaVersion: input.quality.schemaVersion,
      corpusSha256: input.quality.sha256,
      summary,
      mismatches
    },
    normalText,
    rewrite: {
      corpusId: 'rewrite-candidates-v1',
      corpusSchemaVersion: input.rewrite.schemaVersion,
      corpusSha256: input.rewrite.sha256,
      summary: evaluateRewriteCandidates(input.rewrite.cases)
    }
  }
}

function formatMetric(value: number | null): string {
  return value === null ? '—' : value.toFixed(3)
}

function formatRate(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`
}

function metricCells(metrics: Metrics): string {
  return [
    String(metrics.tp),
    String(metrics.fp),
    String(metrics.fn),
    formatMetric(metrics.precision),
    formatMetric(metrics.recall),
    formatMetric(metrics.f1)
  ].join(' | ')
}

/** Render a compact, paste-ready Markdown report for docs/research/benchmark-results.md. */
export function formatQualityMarkdown(report: QualityReport): string {
  const overall = report.quality.summary.overall
  const lines: string[] = [
    '# 検出品質ベースライン',
    '',
    `- 実行日時: ${report.generatedAt}`,
    `- commit: ${report.commit ?? '不明'}`,
    `- 環境: ${report.environment.runtime} / ${report.environment.platform} / ${report.environment.architecture}`,
    `- 注記: ${report.scope}`,
    '',
    '## 1. exact-span 合成コーパス v2',
    '',
    `- コーパス: \`japanese-quality-v2\` (schema ${report.quality.corpusSchemaVersion})`,
    `- SHA-256: \`${report.quality.corpusSha256}\``,
    `- ケース数: ${overall.cases}（正例 ${overall.positiveCases} / 負例 ${overall.negativeCases}）`,
    `- 集計: TP ${overall.counts.tp} / FP ${overall.counts.fp} / FN ${overall.counts.fn}`,
    `- Precision ${formatMetric(overall.metrics.precision)} / Recall ${formatMetric(overall.metrics.recall)} / F1 ${formatMetric(overall.metrics.f1)}（**この合成コーパス上での値**）`,
    `- 負例の誤警告率: ${formatRate(overall.negativeCaseFalseAlarmRate)}（${overall.falsePositiveCases} / ${overall.negativeCases}）`,
    `- 不一致ケース: ${report.quality.mismatches.length}`,
    '',
    '### ルール別',
    '',
    '| ruleId | cases | TP | FP | FN | Precision | Recall | F1 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(report.quality.summary.perRule).map(([ruleId, bucket]) =>
      `| \`${ruleId}\` | ${bucket.cases} | ${metricCells(bucket.metrics)} |`
    ),
    '',
    '### split別',
    '',
    '| split | cases | TP | FP | FN | Precision | Recall | F1 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(report.quality.summary.perSplit).map(([split, bucket]) =>
      `| ${split} | ${bucket.cases} | ${metricCells(bucket.metrics)} |`
    ),
    '',
    '## 2. 正常文負例コーパス v1',
    '',
    `- コーパス: \`${report.normalText.corpusId}\` (schema ${report.normalText.corpusSchemaVersion})`,
    `- SHA-256: \`${report.normalText.corpusSha256}\``,
    `- ケース数: ${report.normalText.cases}（${report.normalText.genres.join(' / ')}）`,
    `- 対象: general プリセットの全自前ルール（fast / deep / idle）`,
    `- 結果: 診断 ${report.normalText.diagnostics.length} 件（誤警告 ${report.normalText.falseAlarmCases} / ${report.normalText.cases}、${formatRate(report.normalText.falseAlarmRate)}）`,
    '- 注記: 作者が作成した正常文フィクスチャであり、実世界の誤警告率ではない。',
    ''
  ]
  if (report.normalText.diagnostics.length > 0) {
    lines.push(
      '### 誤警告の内訳',
      '',
      '| case | tier | ruleId | slice |',
      '|---|---|---|---|',
      ...report.normalText.diagnostics.map((diagnostic) =>
        `| ${diagnostic.id} | ${diagnostic.tier} | \`${diagnostic.ruleId}\` | ${diagnostic.slice.replace(/\|/g, '\\|')} |`
      ),
      ''
    )
  }
  const rewrite = report.rewrite.summary
  lines.push(
    '## 3. 言い換え候補評価コーパス v1',
    '',
    `- コーパス: \`${report.rewrite.corpusId}\` (schema ${report.rewrite.corpusSchemaVersion})`,
    `- SHA-256: \`${report.rewrite.corpusSha256}\``,
    `- ケース数: ${rewrite.cases}（pass ${rewrite.statusCounts.pass} / warn ${rewrite.statusCounts.warn} / reject ${rewrite.statusCounts.reject}）`,
    `- 不一致ケース: ${rewrite.mismatches.length}`,
    '- 注記: 作者が作成した修正候補の安全回帰フィクスチャ。任意の意味評価器はフィクスチャで代替し、実モデルの精度ではない。',
    ''
  )
  if (rewrite.mismatches.length > 0) {
    lines.push(
      '### 不一致の内訳',
      '',
      '| case | expected | actual | missing reasons | check mismatches |',
      '|---|---|---|---|---|',
      ...rewrite.mismatches.map((mismatch) => {
        const checks = mismatch.checkMismatches
          .map((check) => `${check.id}: ${check.expected}→${check.actual}`)
          .join(', ')
        return `| ${mismatch.id} | ${mismatch.expectedStatus} | ${mismatch.actualStatus} | ${mismatch.missingReasons.join(' / ') || '—'} | ${checks || '—'} |`
      }),
      ''
    )
  }
  return lines.join('\n')
}
