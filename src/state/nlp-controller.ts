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
import {
  canReuseAnalysisSnapshot,
  createAnalysisSnapshot,
  type AnalysisSnapshot
} from '../core/nlp/analysis-snapshot'
import type { MorphToken } from '../core/nlp/types'
import { appState } from './app-state'

const NLP_DEBOUNCE_MS = 1500

let nlpClient: NlpWorkerClient | null = null
let nlpTimer: ReturnType<typeof setTimeout> | null = null
let cachedSnapshot: AnalysisSnapshot | null = null

/** 現在の文書revisionに対応するSnapshotを返す。なければ null */
export function getAnalysisSnapshot(): AnalysisSnapshot | null {
  if (cachedSnapshot === null) return null
  if (cachedSnapshot.revision !== appState.revision()) return null
  return cachedSnapshot
}

/** 自分が生成したrevisionのSnapshotだけを破棄する。新しいrevisionのものは消さない。 */
function discardSnapshot(revision: number): void {
  if (cachedSnapshot !== null && cachedSnapshot.revision === revision) cachedSnapshot = null
}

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
    source: 'nlp'
  }
}

async function runNlpAnalysis(): Promise<void> {
  const text = appState.documentText()
  if (!text || text.length === 0) {
    cachedSnapshot = null
    appState.setMorphTokens([])
    appState.setNlpStatus('idle')
    return
  }

  // Gate: IPADIC license must be accepted before requesting NLP analysis.
  if (!appState.config.privacy.ipadicLicenseAccepted) {
    cachedSnapshot = null
    appState.setMorphTokens([])
    appState.setNlpStatus('idle')
    return
  }

  const revision = appState.revision()
  const documentType = appState.docType()
  const cached = cachedSnapshot
  let tokens: readonly MorphToken[]

  if (canReuseAnalysisSnapshot(cached, revision, documentType, text.length)) {
    // 同一revision・同一入力: トークナイザを再実行せずSnapshotを再利用する。
    tokens = cached.tokens
    appState.setNlpStatus('ready')
  } else {
    appState.setNlpStatus('analyzing')

    const identity: NlpSnapshotIdentity = {
      documentRevision: revision,
      workspaceId: appState.activeWorkspaceId() ?? null,
      documentId: appState.activeDocumentId() ?? null,
      profileId: null,
      documentType,
      providerId: 'lindera-ipadic',
      dictionarySha256: IPADIC_ARCHIVE_SPEC.sha256,
      contentNonce: String(Date.now()),
      sourceUtf16Length: text.length
    }

    const outcome = await getNlpClient().request(identity, text)

    if (outcome.status === 'failed') {
      discardSnapshot(revision)
      appState.setMorphTokens([])
      appState.setNlpDiagnostics([])
      appState.setNlpStatus('error')
      return
    }
    if (outcome.status !== 'completed') {
      // rejected or skipped
      discardSnapshot(revision)
      appState.setNlpDiagnostics([])
      appState.setNlpStatus('idle')
      return
    }

    // deliver は isCurrent を通っているため、この直後は revision が一致している。
    tokens = outcome.value
    cachedSnapshot = createAnalysisSnapshot(revision, documentType, text.length, tokens)
    appState.setMorphTokens(tokens)
    appState.setNlpStatus('ready')
  }

  const suggestions = appState.config.nlpSuggestions
  const ruleEnabled = (ruleId: string): boolean => appState.config.rules[ruleId]?.enabled !== false

  // PPDB辞書 (約575KB) は起動時bundleに含めず、必要になったここで取得する。
  // 取得待ちの間に本文が変わった場合は、古い位置の診断を出さないよう破棄する。
  if (suggestions.paraphrase && ruleEnabled(SIMPLE_PPDB_RULE_ID)) await ensureSimplePpdbDictionary()
  if (appState.revision() !== revision) {
    discardSnapshot(revision)
    return
  }

  // 4つのProviderは同じSnapshot.tokensを共有し、個別にトークナイザを呼ばない。
  const lineIndex = new LineIndex(text)
  const diagnostics: Diagnostic[] = [
    ...(suggestions.paraphrase && ruleEnabled(SIMPLE_PPDB_RULE_ID)
      ? findParaphraseCandidates(tokens)
          .map((raw) => toNlpDiagnostic(raw, SIMPLE_PPDB_RULE_ID, lineIndex))
      : []),
    ...(suggestions.bulletize && ruleEnabled(ENUMERATION_RULE_ID)
      ? findEnumerationCandidates(tokens, text)
          .map((raw) => toNlpDiagnostic(raw, ENUMERATION_RULE_ID, lineIndex))
      : []),
    ...(suggestions.particleRepeat && ruleEnabled(PARTICLE_REPETITION_RULE_ID)
      ? findParticleRepetitionCandidates(tokens)
          .map((raw) => toNlpDiagnostic(raw, PARTICLE_REPETITION_RULE_ID, lineIndex))
      : []),
    ...(suggestions.nounChain && ruleEnabled(NOUN_CHAIN_RULE_ID)
      ? findNounChainCandidates(tokens)
          .map((raw) => toNlpDiagnostic(raw, NOUN_CHAIN_RULE_ID, lineIndex))
      : [])
  ]
  appState.setNlpDiagnostics(diagnostics)
}
