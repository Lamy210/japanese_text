import { expect, test } from '@playwright/test'
import {
  formatBrowserLatencyMarkdown,
  runBrowserInputLatencyBenchmark
} from '../tests/performance/browser-input-latency'

test('Browser input latency baseline is measurable in local Chromium', async ({ page }, testInfo) => {
  test.setTimeout(60_000)
  const report = await runBrowserInputLatencyBenchmark(page, { iterations: 5, warmups: 1 })
  await testInfo.attach('browser-input-latency.md', {
    body: formatBrowserLatencyMarkdown(report),
    contentType: 'text/markdown'
  })
  console.info('Browser input latency (environment-specific synthetic baseline):', JSON.stringify(report))

  expect(report.measurement.baselineDiagnostics).toBe(0)
  expect(report.workloads.map((row) => row.workload)).toEqual(['small', 'large'])
  for (const row of report.workloads) {
    expect(row.samples).toBe(5)
    expect(row.inputToNextFrame.p95Ms).toBeGreaterThanOrEqual(row.inputToNextFrame.p50Ms)
    expect(row.inputToDiagnostic.p95Ms).toBeGreaterThanOrEqual(row.inputToDiagnostic.p50Ms)
    // Generous sanity ceiling only; this is not a shared-CI performance gate.
    expect(row.inputToNextFrame.p95Ms).toBeLessThan(1000)
    expect(row.inputToDiagnostic.p95Ms).toBeLessThan(5000)
  }
})
