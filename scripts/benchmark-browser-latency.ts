/**
 * Local browser input-latency baseline through Playwright Chromium.
 * Requires the Vite dev server (default http://localhost:3000).
 * Results are environment-specific; this is not a CI performance gate.
 */
import { chromium } from '@playwright/test'
import {
  BROWSER_LATENCY_WORKLOADS,
  formatBrowserLatencyMarkdown,
  runBrowserInputLatencyBenchmark,
  type BrowserLatencyWorkload
} from '../tests/performance/browser-input-latency'

function valueOf(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index < 0) return undefined
  const value = args[index + 1]
  if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${flag}`)
  return value
}

function intOption(args: string[], flag: string): number | undefined {
  const raw = valueOf(args, flag)
  if (raw === undefined) return undefined
  const value = Number(raw)
  if (!Number.isSafeInteger(value)) throw new Error(`Invalid integer for ${flag}: ${raw}`)
  return value
}

const args = process.argv.slice(2)
const json = args.includes('--json')
const url = valueOf(args, '--url') ?? 'http://localhost:3000/'
const iterations = intOption(args, '--iterations')
const warmups = intOption(args, '--warmups')
const workloads = valueOf(args, '--workloads')?.split(',').filter(Boolean) as BrowserLatencyWorkload[] | undefined
if (workloads !== undefined && workloads.some((workload) => !BROWSER_LATENCY_WORKLOADS.includes(workload))) {
  throw new Error(`Unknown workload. Expected: ${BROWSER_LATENCY_WORKLOADS.join(',')}`)
}

const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const report = await runBrowserInputLatencyBenchmark(page, {
    url,
    workloads,
    iterations,
    warmups
  })
  if (json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  } else {
    process.stdout.write(formatBrowserLatencyMarkdown(report) + '\n')
  }
} finally {
  await browser.close()
}
