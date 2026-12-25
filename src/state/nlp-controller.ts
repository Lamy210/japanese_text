/**
 * NLP Controller — AP-10 (stage 2): NLP Worker結果をapp-stateに統合する配管
 *
 * 既存の Analysis Worker (Fast/Deep/Idle) とは独立したライフサイクルで動作する。
 * WASM初期化+辞書ロードのコストが高いため、デバウンスは1500msと長めに設定。
 */

import { NlpWorkerClient } from '../core/nlp/worker-client'
import type { NlpSnapshotIdentity } from '../core/nlp/session-coordinator'
import { ensureSimplePpdbDictionary, findParaphraseCandidates, SIMPLE_PPDB_RULE_ID } from '../core/nlp/simple-ppdb-provider'
import { findEnumerationCandidates, ENUMERATION_RULE_ID } from '../core/nlp/enumeration-provider'
import {
  findParticleRepetitionCandidates,
  PARTICLE_REPETITION_RULE_ID
} from '../core/nlp/particle-repetition-provider'
import {
  findNounChainCandidates,
  NOUN_CHAIN_RULE_ID
} from '../core/nlp/noun-chain-provider'
import { LineIndex } from '../core/text/positions'
import { IPADIC_ARCHIVE_SPEC } from '../core/nlp/ipadic-archive-spec'
import type { Diagnostic, RawDiagnostic } from '../core/types'
import { appState } from './app-state'

const NLP_DEBOUNCE_MS = 1500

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

/** NLP Provider の生診断をUI用Diagnosticへ持ち上げる */
function toNlpDiagnostic(
  raw: RawDiagnostic & { id: string },
  ruleId: string,
  lineIndex: LineIndex
): Diagnostic {
  const pos = lineIndex.posFromOffset(raw.start)
  return {
    id: raw.id,
    ruleId,
    severity: raw.severity ?? 'info',
    message: raw.message,
    start: raw.start,
    end: raw.end,
    line: pos.line,
    column: pos.column,
    fixKind: raw.fixKind ?? 'none',
    replacement: raw.replacement,
    alternatives: raw.alternatives,
    source: 'core'
  }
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
    dictionarySha256: IPADIC_ARCHIVE_SPEC.sha256,
    contentNonce: String(Date.now()),
    sourceUtf16Length: text.length
  }

  const client = getNlpClient()
  const outcome = await client.request(snapshot, text)

  if (outcome.status === 'completed') {
    appState.setMorphTokens(outcome.value)
    appState.setNlpStatus('ready')

    const suggestions = appState.config.nlpSuggestions

    // PPDB辞書 (約575KB) は起動時bundleに含めず、必要になったここで取得する。
    // 取得待ちの間に本文が変わった場合は、古い位置の診断を出さないよう破棄する。
    if (suggestions.paraphrase) await ensureSimplePpdbDictionary()
    if (appState.revision() !== snapshot.documentRevision) return

    // 形態素解析結果からNLP系の診断を生成する:
    // Simple PPDB の言い換え + 列挙の箇条書き化 (設定で個別にON/OFF)
    const lineIndex = new LineIndex(text)
    const diagnostics: Diagnostic[] = [
      ...(suggestions.paraphrase
        ? findParaphraseCandidates(outcome.value)
            .map((raw) => toNlpDiagnostic(raw, SIMPLE_PPDB_RULE_ID, lineIndex))
        : []),
      ...(suggestions.bulletize
        ? findEnumerationCandidates(outcome.value, text)
            .map((raw) => toNlpDiagnostic(raw, ENUMERATION_RULE_ID, lineIndex))
        : []),
      ...(suggestions.particleRepeat
        ? findParticleRepetitionCandidates(outcome.value)
            .map((raw) => toNlpDiagnostic(raw, PARTICLE_REPETITION_RULE_ID, lineIndex))
        : []),
      ...(suggestions.nounChain
        ? findNounChainCandidates(outcome.value)
            .map((raw) => toNlpDiagnostic(raw, NOUN_CHAIN_RULE_ID, lineIndex))
        : [])
    ]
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
