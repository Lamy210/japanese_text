/**
 * NLP Controller — AP-10 (stage 2): NLP Worker結果をapp-stateに統合する配管
 *
 * 既存の Analysis Worker (Fast/Deep/Idle) とは独立したライフサイクルで動作する。
 * WASM初期化+辞書ロードのコストが高いため、デバウンスは1500msと長めに設定。
 */

import { NlpWorkerClient } from '../core/nlp/worker-client'
import type { NlpSnapshotIdentity } from '../core/nlp/session-coordinator'
import { findParaphraseCandidates, SIMPLE_PPDB_RULE_ID } from '../core/nlp/simple-ppdb-provider'
import type { Diagnostic } from '../core/types'
import { appState } from './app-state'

const NLP_DEBOUNCE_MS = 1500

/** Dummy SHA-256 for PoC; must be replaced with actual OPFS dictionary hash. */
const DUMMY_DICTIONARY_SHA256 = '0'.repeat(64)

let nlpClient: NlpWorkerClient | null = null
let nlpTimer: ReturnType<typeof setTimeout> | null = null

function getNlpClient(): NlpWorkerClient {
  if (nlpClient === null) {
    nlpClient = new NlpWorkerClient({
      isCurrent: (snapshot) => {
        return snapshot.documentRevision === appState.revision()
      }
    })
  }
  return nlpClient
}

/** Schedule an NLP analysis after the debounce period. Cancels any pending schedule. */
export function scheduleNlpAnalysis(): void {
  if (nlpTimer !== null) clearTimeout(nlpTimer)
  nlpTimer = setTimeout(() => {
    nlpTimer = null
    void runNlpAnalysis()
  }, NLP_DEBOUNCE_MS)
}

async function runNlpAnalysis(): Promise<void> {
  const text = appState.documentText()
  if (!text || text.length === 0) {
    appState.setMorphTokens([])
    appState.setNlpStatus('idle')
    return
  }

  // Gate: IPADIC license must be accepted before requesting NLP analysis.
  // Without this gate, the Worker would always return 'provider-unavailable'
  // because extractVerifiedIpadicArchive requires licenseReview: 'approved'.
  if (!appState.config.privacy.ipadicLicenseAccepted) {
    appState.setMorphTokens([])
    appState.setNlpStatus('idle')
    return
  }

  appState.setNlpStatus('analyzing')

  const snapshot: NlpSnapshotIdentity = {
    documentRevision: appState.revision(),
    workspaceId: appState.activeWorkspaceId() ?? null,
    documentId: appState.activeDocumentId() ?? null,
    profileId: null,
    documentType: appState.docType(),
    providerId: 'lindera-ipadic',
    dictionarySha256: DUMMY_DICTIONARY_SHA256,
    contentNonce: String(Date.now()),
    sourceUtf16Length: text.length
  }

  const client = getNlpClient()
  const outcome = await client.request(snapshot, text)

  if (outcome.status === 'completed') {
    appState.setMorphTokens(outcome.value)
    appState.setNlpStatus('ready')

    // Simple PPDB Provider: 形態素解析結果から言い換え候補を生成
    const rawDiags = findParaphraseCandidates(outcome.value)
    const diagnostics: Diagnostic[] = rawDiags.map((raw) => ({
      id: raw.id,
      ruleId: SIMPLE_PPDB_RULE_ID,
      severity: raw.severity ?? 'info',
      message: raw.message,
      start: raw.start,
      end: raw.end,
      line: 1, // NLP由来は行番号不要（エディタ側で計算）
      column: raw.start + 1,
      fixKind: raw.fixKind ?? 'none',
      replacement: raw.replacement,
      alternatives: raw.alternatives,
      source: 'core' as const
    }))
    appState.setNlpDiagnostics(diagnostics)
  } else if (outcome.status === 'failed') {
    appState.setMorphTokens([])
    appState.setNlpDiagnostics([])
    appState.setNlpStatus('error')
  } else {
    // rejected or skipped
    appState.setNlpDiagnostics([])
    appState.setNlpStatus('idle')
  }
}
