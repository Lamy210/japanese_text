/**
 * Browser input-latency measurement through Playwright.
 *
 * Appends a full-width comma to a clean synthetic document and measures from the
 * actual browser `input` event to (a) the next animation frame callback and
 * (b) the fast-tier diagnostic appearing in the diagnostics panel. This includes
 * the app's fast-tier debounce and Worker round-trip; it does not measure
 * Worker cold start, deep/idle tiers, real-world documents or production network.
 */
import type { Page } from '@playwright/test'
import { summarizeLatency, type LatencySummary } from './workloads'

export type BrowserLatencyWorkload = 'small' | 'large'

export const BROWSER_LATENCY_WORKLOAD_SIZES: Record<BrowserLatencyWorkload, number> = {
  small: 1_000,
  large: 10_000
}

export const BROWSER_LATENCY_WORKLOADS: readonly BrowserLatencyWorkload[] = ['small', 'large']

const TARGET_RULE_ID = 'typography/punctuation'
const TRIGGER_TEXT = '，'
const SELECT_ALL = 'ControlOrMeta+A'

const SUBJECTS = ['設計方針', '実装手順', '試験結果', '運用体制', '監視項目', '移行計画'] as const
const ACTIONS = [
  'を確認しました。',
  'を整理します。',
  'を記録しました。',
  'を共有します。',
  'を検証しました。',
  'を更新します。'
] as const

/** Deterministic clean baseline document with zero diagnostics in the general preset. */
export function createBrowserLatencyWorkload(kind: BrowserLatencyWorkload): string {
  const target = BROWSER_LATENCY_WORKLOAD_SIZES[kind]
  const parts: string[] = []
  let length = 0
  let index = 0
  while (length < target) {
    const sentence = `第${index + 1}回の${SUBJECTS[index % SUBJECTS.length]}${ACTIONS[index % ACTIONS.length]}`
    parts.push(sentence)
    length += sentence.length
    index++
    if (index % 4 === 0) {
      parts.push('\n\n')
      length += 2
    }
  }
  return parts.join('')
}

export interface BrowserLatencyOptions {
  workloads?: readonly BrowserLatencyWorkload[]
  iterations?: number
  warmups?: number
  timeoutMs?: number
  /** URL to navigate to before measuring. Defaults to the page fixture's baseURL root. */
  url?: string
  now?: () => number
}

export interface BrowserLatencyWorkloadResult {
  workload: BrowserLatencyWorkload
  baselineUtf16Length: number
  samples: number
  /** `input` event to requestAnimationFrame callback (not an actual paint timestamp). */
  inputToNextFrame: LatencySummary
  /** `input` event to the fast-tier diagnostic appearing in the diagnostics panel. */
  inputToDiagnostic: LatencySummary
}

export interface BrowserLatencyReport {
  schemaVersion: 1
  generatedAt: string
  scope: string
  environment: {
    userAgent: string
  }
  measurement: {
    trigger: string
    ruleId: string
    iterations: number
    warmups: number
    baselineDiagnostics: number
  }
  workloads: BrowserLatencyWorkloadResult[]
}

interface ProbeSample {
  inputAt: number
  frameAt: number
  diagnosticAt: number
}

interface ProbeWindow {
  __inputLatencyProbe?: {
    arm: () => void
    read: () => ProbeSample | null
  }
}

async function installProbe(page: Page): Promise<void> {
  await page.evaluate((targetRuleId) => {
    const w = window as unknown as ProbeWindow
    const panel = document.querySelector('.diagnostics-panel')
    const content = document.querySelector('.cm-content')
    if (panel === null || content === null) throw new Error('Editor or diagnostics panel is missing')
    const state = { armed: false, inputAt: 0, frameAt: 0, diagnosticAt: 0 }
    const hasTargetRule = (): boolean =>
      Array.from(panel.querySelectorAll('.diagnostic-item')).some(
        (item) => item.querySelector('.rule-id')?.textContent === targetRuleId
      )
    new MutationObserver(() => {
      if (state.armed && state.diagnosticAt === 0 && hasTargetRule()) {
        state.diagnosticAt = performance.now()
      }
    }).observe(panel, { childList: true, subtree: true, characterData: true })
    content.addEventListener('input', () => {
      if (!state.armed) return
      state.inputAt = performance.now()
      state.frameAt = 0
      requestAnimationFrame(() => {
        if (state.armed && state.frameAt === 0) state.frameAt = performance.now()
      })
    }, true)
    w.__inputLatencyProbe = {
      arm: () => {
        state.armed = true
        state.inputAt = 0
        state.frameAt = 0
        state.diagnosticAt = 0
      },
      read: () => state.inputAt > 0 && state.diagnosticAt > 0
        ? { inputAt: state.inputAt, frameAt: state.frameAt, diagnosticAt: state.diagnosticAt }
        : null
    }
  }, TARGET_RULE_ID)
}

async function waitForAnalysisIdle(page: Page, timeoutMs: number): Promise<void> {
  await page.waitForFunction(() => {
    const bar = document.querySelector('.status-bar')
    if (bar === null) return false
    const text = bar.textContent ?? ''
    return !text.includes('解析中') &&
      /fast \d+ms/.test(text) && /deep \d+ms/.test(text) && /idle \d+ms/.test(text)
  }, null, { timeout: timeoutMs })
}

async function waitForRuleCount(page: Page, present: boolean, timeoutMs: number): Promise<void> {
  await page.waitForFunction(({ ruleId, wanted }) => {
    const found = Array.from(document.querySelectorAll('.diagnostics-panel .diagnostic-item')).some(
      (item) => item.querySelector('.rule-id')?.textContent === ruleId
    )
    return found === wanted
  }, { ruleId: TARGET_RULE_ID, wanted: present }, { timeout: timeoutMs })
}

function validateOptions(options: BrowserLatencyOptions): Required<Omit<BrowserLatencyOptions, 'now'>> {
  const workloads = options.workloads ?? BROWSER_LATENCY_WORKLOADS
  const iterations = options.iterations ?? 10
  const warmups = options.warmups ?? 2
  const timeoutMs = options.timeoutMs ?? 10_000
  const url = options.url ?? '/'
  if (workloads.length === 0 || new Set(workloads).size !== workloads.length ||
      workloads.some((workload) => !BROWSER_LATENCY_WORKLOADS.includes(workload))) {
    throw new Error('Invalid browser latency workloads')
  }
  if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > 30 ||
      !Number.isSafeInteger(warmups) || warmups < 0 || warmups > 10 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000 ||
      workloads.length * (iterations + warmups) > 80) {
    throw new Error('Invalid or excessive browser latency plan')
  }
  return { workloads, iterations, warmups, timeoutMs, url }
}

async function measureOne(page: Page, timeoutMs: number): Promise<{ frameMs: number; diagnosticMs: number }> {
  await page.evaluate(() => {
    const probe = (window as unknown as ProbeWindow).__inputLatencyProbe
    if (probe === undefined) throw new Error('Input latency probe is not installed')
    probe.arm()
  })
  await page.keyboard.type(TRIGGER_TEXT)
  await page.waitForFunction(() => {
    const probe = (window as unknown as ProbeWindow).__inputLatencyProbe
    const sample = probe?.read()
    return sample !== null && sample !== undefined && sample.frameAt > 0
  }, null, { timeout: timeoutMs })
  const sample = await page.evaluate(() => {
    const probe = (window as unknown as ProbeWindow).__inputLatencyProbe
    return probe?.read() ?? null
  })
  if (sample === null) throw new Error('Input latency probe returned no sample')
  await page.keyboard.press('Backspace')
  await waitForRuleCount(page, false, timeoutMs)
  await waitForAnalysisIdle(page, timeoutMs)
  return {
    frameMs: Math.max(0, sample.frameAt - sample.inputAt),
    diagnosticMs: Math.max(0, sample.diagnosticAt - sample.inputAt)
  }
}

export async function runBrowserInputLatencyBenchmark(
  page: Page,
  options: BrowserLatencyOptions = {}
): Promise<BrowserLatencyReport> {
  const plan = validateOptions(options)
  const now = options.now ?? (() => Date.now())
  await page.goto(plan.url)
  await page.waitForSelector('.cm-editor', { timeout: plan.timeoutMs })
  await waitForAnalysisIdle(page, plan.timeoutMs)
  await installProbe(page)

  const results: BrowserLatencyWorkloadResult[] = []
  let baselineDiagnostics = 0
  for (const workload of plan.workloads) {
    const baseline = createBrowserLatencyWorkload(workload)
    const content = page.locator('.cm-content')
    await content.click()
    await page.keyboard.press(SELECT_ALL)
    await page.keyboard.insertText(baseline)
    await waitForAnalysisIdle(page, plan.timeoutMs)
    const baselineCount = await page.locator('.diagnostics-panel .diagnostic-item').count()
    baselineDiagnostics += baselineCount
    if (baselineCount !== 0) {
      throw new Error(`Baseline document for ${workload} produced ${baselineCount} diagnostics`)
    }

    for (let i = 0; i < plan.warmups; i++) await measureOne(page, plan.timeoutMs)
    const frames: number[] = []
    const diagnostics: number[] = []
    for (let i = 0; i < plan.iterations; i++) {
      const sample = await measureOne(page, plan.timeoutMs)
      frames.push(sample.frameMs)
      diagnostics.push(sample.diagnosticMs)
    }
    results.push({
      workload,
      baselineUtf16Length: baseline.length,
      samples: plan.iterations,
      inputToNextFrame: summarizeLatency(frames),
      inputToDiagnostic: summarizeLatency(diagnostics)
    })
  }

  const userAgent = await page.evaluate(() => navigator.userAgent)
  return {
    schemaVersion: 1,
    generatedAt: new Date(now()).toISOString(),
    scope:
      'Headless Chromium against the local dev server. Measures appending one trigger character to a clean synthetic document: browser input event -> next animation frame callback, and input event -> fast-tier diagnostic rendered in the diagnostics panel. Includes the fast-tier debounce and Worker round-trip. Excludes paint confirmation, Worker cold start, deep/idle tiers, NLP models, production network and real user documents. Absolute values are environment-specific.',
    environment: { userAgent },
    measurement: {
      trigger: TRIGGER_TEXT,
      ruleId: TARGET_RULE_ID,
      iterations: plan.iterations,
      warmups: plan.warmups,
      baselineDiagnostics
    },
    workloads: results
  }
}

function ms(value: number): string {
  return `${value.toFixed(1)}ms`
}

export function formatBrowserLatencyMarkdown(report: BrowserLatencyReport): string {
  const lines = [
    '# 実ブラウザ入力遅延ベースライン',
    '',
    `- 実行日時: ${report.generatedAt}`,
    `- 環境: ${report.environment.userAgent}`,
    `- 計測対象: クリーンな合成文書末尾へ「${report.measurement.trigger}」を1文字入力`,
    `- ルール: \`${report.measurement.ruleId}\`（fast tier、debounce 100ms を含む）`,
    `- 試行: warmup ${report.measurement.warmups} 回 + 計測 ${report.measurement.iterations} 回 / workload`,
    `- 注記: ${report.scope}`,
    '',
    '| workload | ベースライン文字数 | n | frame p50 / p95 | 診断反映 p50 / p95 / p99 |',
    '|---|---:|---:|---:|---:|',
    ...report.workloads.map((row) =>
      `| ${row.workload} | ${row.baselineUtf16Length} | ${row.samples} | ${ms(row.inputToNextFrame.p50Ms)} / ${ms(row.inputToNextFrame.p95Ms)} | ${ms(row.inputToDiagnostic.p50Ms)} / ${ms(row.inputToDiagnostic.p95Ms)} / ${ms(row.inputToDiagnostic.p99Ms)} |`
    ),
    '',
    '- `frame` は入力イベントから次の requestAnimationFrame コールバックまでの時間で、実描画完了そのものではない。',
    '- `診断反映` はアプリ内の fast tier debounce (100ms) と Worker 往復、DOM 更新を含む。',
    ''
  ]
  return lines.join('\n')
}
