import { describe, expect, test } from 'vitest'
import type { Page } from '@playwright/test'
import { createDefaultConfig } from '../../src/core/config/validate'
import { runOwnRules } from '../../src/core/engine/engine'
import {
  BROWSER_LATENCY_WORKLOAD_SIZES,
  createBrowserLatencyWorkload,
  formatBrowserLatencyMarkdown,
  runBrowserInputLatencyBenchmark,
  type BrowserLatencyReport
} from './browser-input-latency'

describe('browser input latency benchmark helpers', () => {
  test('generates clean deterministic baselines at the configured sizes', () => {
    const config = createDefaultConfig()
    for (const kind of ['small', 'large'] as const) {
      const first = createBrowserLatencyWorkload(kind)
      const second = createBrowserLatencyWorkload(kind)
      expect(first).toBe(second)
      expect(first.length).toBeGreaterThanOrEqual(BROWSER_LATENCY_WORKLOAD_SIZES[kind])
      expect(first.length).toBeLessThanOrEqual(BROWSER_LATENCY_WORKLOAD_SIZES[kind] + 64)
      const diagnostics = (['fast', 'deep', 'idle'] as const).flatMap(
        (tier) => runOwnRules(first, config, tier, 'markdown').diagnostics
      )
      expect(diagnostics).toEqual([])
    }
  })

  test('rejects invalid or excessive plans before touching the browser', async () => {
    const page = {} as Page
    await expect(runBrowserInputLatencyBenchmark(page, { workloads: [] })).rejects.toThrow('Invalid browser latency workloads')
    await expect(runBrowserInputLatencyBenchmark(page, {
      workloads: ['small', 'small']
    })).rejects.toThrow('Invalid browser latency workloads')
    await expect(runBrowserInputLatencyBenchmark(page, { iterations: 0 })).rejects.toThrow('Invalid or excessive')
    await expect(runBrowserInputLatencyBenchmark(page, { warmups: 11 })).rejects.toThrow('Invalid or excessive')
    await expect(runBrowserInputLatencyBenchmark(page, { iterations: 31 })).rejects.toThrow('Invalid or excessive')
  })

  test('formats the report with workload lengths, environment, and synthetic caveats', () => {
    const report: BrowserLatencyReport = {
      schemaVersion: 1,
      generatedAt: '2026-12-29T00:00:00.000Z',
      scope: 'test scope; not production',
      environment: { userAgent: 'TestBrowser/1.0' },
      measurement: {
        trigger: '，',
        ruleId: 'typography/punctuation',
        iterations: 5,
        warmups: 1,
        baselineDiagnostics: 0
      },
      workloads: [{
        workload: 'small',
        baselineUtf16Length: 1011,
        samples: 5,
        inputToNextFrame: { count: 5, minMs: 4, p50Ms: 5.2, p95Ms: 8.4, p99Ms: 8.4, maxMs: 8.4 },
        inputToDiagnostic: { count: 5, minMs: 110, p50Ms: 115.6, p95Ms: 120.1, p99Ms: 120.1, maxMs: 120.1 }
      }]
    }
    const markdown = formatBrowserLatencyMarkdown(report)
    expect(markdown).toContain('# 実ブラウザ入力遅延ベースライン')
    expect(markdown).toContain('TestBrowser/1.0')
    expect(markdown).toContain('| small | 1011 | 5 | 5.2ms / 8.4ms | 115.6ms / 120.1ms / 120.1ms |')
    expect(markdown).toContain('test scope; not production')
    expect(markdown).toContain('requestAnimationFrame')
  })
})
