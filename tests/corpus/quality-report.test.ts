import { describe, expect, test } from 'vitest'
import qualityData from './japanese-quality-v2.json'
import normalData from './normal-text-v1.json'
import rewriteData from './rewrite-candidates-v1.json'
import {
  analyzeQualitySamples,
  buildQualityReport,
  formatQualityMarkdown,
  type NormalTextSample,
  type QualityReport,
  type QualitySample
} from './quality-report'
import type { RewriteCandidateCase } from './rewrite-quality'

const qualityCases = qualityData.cases as QualitySample[]
const normalCases = normalData.cases as NormalTextSample[]
const rewriteCases = rewriteData.cases as RewriteCandidateCase[]

function input() {
  return {
    quality: {
      sha256: 'quality-fixture-hash',
      schemaVersion: qualityData.schemaVersion,
      cases: qualityCases
    },
    normalText: {
      sha256: 'normal-fixture-hash',
      schemaVersion: normalData.schemaVersion,
      cases: normalCases
    },
    rewrite: {
      sha256: 'rewrite-fixture-hash',
      schemaVersion: rewriteData.schemaVersion,
      cases: rewriteCases
    },
    metadata: {
      generatedAt: '2026-12-26T00:00:00.000Z',
      commit: 'abc1234',
      environment: { runtime: 'bun test', platform: 'test', architecture: 'test' }
    }
  }
}

describe('quality report builder', () => {
  test('summarizes the authored exact-span fixture and normal-text fixture', () => {
    const report = buildQualityReport(input())
    expect(report.schemaVersion).toBe(1)
    expect(report.commit).toBe('abc1234')
    expect(report.quality.corpusId).toBe('japanese-quality-v2')
    expect(report.quality.corpusSchemaVersion).toBe(2)
    expect(report.quality.summary.overall.cases).toBe(172)
    expect(report.quality.summary.overall.counts).toEqual({ tp: 78, fp: 0, fn: 0 })
    expect(report.quality.summary.overall.metrics.f1).toBe(1)
    expect(Object.keys(report.quality.summary.perRule)).toHaveLength(10)
    expect(report.quality.mismatches).toEqual([])
    expect(report.normalText.corpusId).toBe('normal-text-v1')
    expect(report.normalText.cases).toBe(32)
    expect(report.normalText.genres).toHaveLength(8)
    expect(report.normalText.diagnostics).toEqual([])
    expect(report.normalText.falseAlarmCases).toBe(0)
    expect(report.normalText.falseAlarmRate).toBe(0)
    expect(report.rewrite.corpusId).toBe('rewrite-candidates-v1')
    expect(report.rewrite.corpusSchemaVersion).toBe(1)
    expect(report.rewrite.summary.cases).toBe(17)
    expect(report.rewrite.summary.statusCounts).toEqual({ pass: 5, warn: 5, reject: 7 })
    expect(report.rewrite.summary.mismatches).toEqual([])
  })

  test('reports exact-span mismatches instead of hiding them in aggregate counts', () => {
    const broken = structuredClone(qualityCases[0]!) as QualitySample
    broken.id = 'broken'
    broken.expected = []
    const { rows, mismatches } = analyzeQualitySamples([broken])
    expect(rows).toHaveLength(1)
    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]?.id).toBe('broken')
    expect(mismatches[0]?.gold).toEqual([])
    expect(mismatches[0]?.predicted.length).toBeGreaterThan(0)
  })

  test('renders a paste-ready Markdown report with corpus hashes and synthetic warnings', () => {
    const report = buildQualityReport(input())
    const markdown = formatQualityMarkdown(report)
    expect(markdown).toContain('# 検出品質ベースライン')
    expect(markdown).toContain('NOT real-world accuracy')
    expect(markdown).toContain(`\`${report.quality.corpusSha256}\``)
    expect(markdown).toContain(`\`${report.normalText.corpusSha256}\``)
    expect(markdown).toContain('TP 78 / FP 0 / FN 0')
    expect(markdown).toContain('Precision 1.000 / Recall 1.000 / F1 1.000')
    expect(markdown).toContain('| `wording/double-honorific` |')
    expect(markdown).toContain('| development |')
    expect(markdown).toContain('| holdout |')
    expect(markdown).toContain('診断 0 件（誤警告 0 / 32、0.0%）')
    expect(markdown).toContain('## 3. 言い換え候補評価コーパス v1')
    expect(markdown).toContain('`rewrite-fixture-hash`')
    expect(markdown).toContain('ケース数: 17（pass 5 / warn 5 / reject 7）')
    expect(markdown).not.toContain('誤警告の内訳')
    expect(markdown).not.toContain('不一致の内訳')
  })

  test('renders false-alarm details and null metrics honestly', () => {
    const report: QualityReport = buildQualityReport(input())
    const withAlarm: QualityReport = {
      ...report,
      normalText: {
        ...report.normalText,
        diagnostics: [{
          id: 'business-1',
          tier: 'fast',
          ruleId: 'style/demo',
          start: 0,
          end: 2,
          slice: 'a|b',
          message: 'demo'
        }],
        falseAlarmCases: 1,
        falseAlarmRate: 1 / 32
      }
    }
    const markdown = formatQualityMarkdown(withAlarm)
    expect(markdown).toContain('誤警告の内訳')
    expect(markdown).toContain('| business-1 | fast | `style/demo` | a\\|b |')

    const emptyQuality: QualityReport = {
      ...report,
      quality: {
        ...report.quality,
        summary: {
          ...report.quality.summary,
          overall: {
            ...report.quality.summary.overall,
            metrics: { tp: 0, fp: 0, fn: 0, precision: null, recall: null, f1: null }
          }
        }
      }
    }
    expect(formatQualityMarkdown(emptyQuality)).toContain('—')

    const withRewriteMismatch: QualityReport = {
      ...report,
      rewrite: {
        ...report.rewrite,
        summary: {
          cases: 1,
          statusCounts: { pass: 0, warn: 0, reject: 1 },
          mismatches: [{
            id: 'broken-case',
            expectedStatus: 'pass',
            actualStatus: 'reject',
            missingReasons: ['数値'],
            checkMismatches: [{ id: 'logic:negation', expected: 'pass', actual: 'reject' }]
          }]
        }
      }
    }
    const mismatchMarkdown = formatQualityMarkdown(withRewriteMismatch)
    expect(mismatchMarkdown).toContain('不一致の内訳')
    expect(mismatchMarkdown).toContain('| broken-case | pass | reject | 数値 | logic:negation: pass→reject |')
  })
})
