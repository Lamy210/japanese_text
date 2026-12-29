/**
 * Run with `bun run bench:quality` (Markdown) or `bun run bench:quality -- --json`.
 * Evaluates the authored exact-span corpus and the authored normal-text
 * regression corpus. These are synthetic fixtures, NOT real-world accuracy.
 * Exits non-zero when exact-span mismatches or normal-text false alarms exist.
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildQualityReport,
  formatQualityMarkdown,
  type NormalTextSample,
  type QualitySample
} from '../tests/corpus/quality-report'
import type { RewriteCandidateCase } from '../tests/corpus/rewrite-quality'

type QualityCorpusFile = {
  schemaVersion: number
  cases: QualitySample[]
}

type NormalTextCorpusFile = {
  schemaVersion: number
  cases: NormalTextSample[]
}

type RewriteCorpusFile = {
  schemaVersion: number
  cases: RewriteCandidateCase[]
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function readCorpus<T>(path: string): { data: T; sha256: string } {
  const bytes = readFileSync(resolve(import.meta.dir, '..', path))
  return { data: JSON.parse(bytes.toString('utf8')) as T, sha256: sha256(bytes) }
}

function currentCommit(): string | null {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim() || null
  } catch {
    return null
  }
}

const args = new Set(process.argv.slice(2))
const json = args.has('--json')

const quality = readCorpus<QualityCorpusFile>('tests/corpus/japanese-quality-v2.json')
const normalText = readCorpus<NormalTextCorpusFile>('tests/corpus/normal-text-v1.json')
const rewrite = readCorpus<RewriteCorpusFile>('tests/corpus/rewrite-candidates-v1.json')
if (quality.data.schemaVersion !== 2) {
  throw new Error(`Unsupported quality corpus schema: ${quality.data.schemaVersion}`)
}
if (normalText.data.schemaVersion !== 1) {
  throw new Error(`Unsupported normal-text corpus schema: ${normalText.data.schemaVersion}`)
}
if (rewrite.data.schemaVersion !== 1) {
  throw new Error(`Unsupported rewrite corpus schema: ${rewrite.data.schemaVersion}`)
}

const report = buildQualityReport({
  quality: {
    sha256: quality.sha256,
    schemaVersion: quality.data.schemaVersion,
    cases: quality.data.cases
  },
  normalText: {
    sha256: normalText.sha256,
    schemaVersion: normalText.data.schemaVersion,
    cases: normalText.data.cases
  },
  rewrite: {
    sha256: rewrite.sha256,
    schemaVersion: rewrite.data.schemaVersion,
    cases: rewrite.data.cases
  },
  metadata: {
    generatedAt: new Date().toISOString(),
    commit: currentCommit(),
    environment: {
      runtime: `bun ${Bun.version}`,
      platform: process.platform,
      architecture: process.arch
    }
  }
})

if (json) {
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
} else {
  process.stdout.write(formatQualityMarkdown(report) + '\n')
}

if (
  report.quality.mismatches.length > 0
  || report.normalText.diagnostics.length > 0
  || report.rewrite.summary.mismatches.length > 0
) {
  process.exitCode = 1
}
