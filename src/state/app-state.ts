/**
 * アプリケーション状態 — 仕様書 §40 State Management
 *
 * Redux等のglobal state libraryは導入せず、SolidJS primitives (signal / store) を利用する。
 */

import { batch, createMemo, createSignal, createRoot } from 'solid-js'
import { createStore } from 'solid-js/store'
import type { Diagnostic, DocumentType, RuleError, RuleTier } from '../core/types'
import { splitSentences, isSubstantiveSentence } from '../core/text/segmenter'
import {
  type AppConfig,
  type NgWordEntry,
  type PresetId,
  type TermEntry,
  type ThemeMode
} from '../core/config/schema'
import { createDefaultConfig, validateAppConfig } from '../core/config/validate'
import type { ValidateConfigOptions } from '../core/config/validate'
import { getPreset } from '../core/config/presets'
import { getProseSmellForRule, type ProseSmellId } from '../core/rules/smell-mapping'
import type { RefactorIntent } from '../core/refactor/types'
import { getIntentMapForRule } from '../core/refactor/intent-registry'
import { fixCandidates } from '../core/diagnostic-fixes'
import type { DocumentSnapshot } from '../core/workspace/types'
import type { DocumentSummary } from '../document/types'
import type { MorphToken } from '../core/nlp/types'
import type { NlpStatus } from '../core/nlp/nlp-status'
import type { SnapshotSummary } from '../history/types'
import type { WorkspaceSummary } from '../workspace/workspace-service'
import type { StorageCapability } from '../workspace/storage-capability'
import { WELCOME_DOCUMENT } from './welcome-document'
import { scheduleNlpAnalysis } from './nlp-controller'
import {
  MAX_IGNORED_PER_DOCUMENT,
  createIgnoredDiagnostic,
  documentIgnoreScope,
  isIgnoredDiagnostic,
  type IgnoredDiagnostic
} from './ignored-diagnostics'

export interface TierResult {
  revision: number
  diagnostics: Diagnostic[]
  ruleErrors: RuleError[]
  durationMs: number
}

export type AnalysisStatus = 'idle' | 'linting' | 'error' | 'off'
export type WorkerStatus = 'starting' | 'ok' | 'error'

const [documentText, setDocumentText] = createSignal<string>(WELCOME_DOCUMENT)
const [documentName, setDocumentName] = createSignal<string>('welcome.md')
const [docType, setDocType] = createSignal<DocumentType>('markdown')
const [revision, setRevision] = createSignal<number>(0)
const [documentSummaries, setDocumentSummaries] = createSignal<DocumentSummary[]>([])
const [activeDocumentId, setActiveDocumentId] = createSignal<string | undefined>(undefined)
const [activeWorkspaceId, setActiveWorkspaceId] = createSignal<string | undefined>(undefined)
const [documentLibraryReady, setDocumentLibraryReady] = createSignal(false)
const [documentMutationPending, setDocumentMutationPending] = createSignal(false)
const [documentSidebarOpen, setDocumentSidebarOpen] = createSignal(true)
const [documentFilter, setDocumentFilter] = createSignal('')

const [historyOpen, setHistoryOpen] = createSignal(false)
const [historyLoading, setHistoryLoading] = createSignal(false)
const [historyMutationPending, setHistoryMutationPending] = createSignal(false)
const [historyEntries, setHistoryEntries] = createSignal<SnapshotSummary[]>([])
const [selectedHistorySnapshot, setSelectedHistorySnapshot] = createSignal<DocumentSnapshot | undefined>(undefined)

const [tierResults, setTierResults] = createStore<Record<RuleTier, TierResult | undefined>>({
  fast: undefined,
  deep: undefined,
  idle: undefined
})
const [selectedDiagnosticId, setSelectedDiagnosticId] = createSignal<string | null>(null)
const [severityFilter, setSeverityFilter] = createSignal<'all' | 'error' | 'warning' | 'info'>('all')
/**
 * スメル内訳から選んだ絞り込み。null は絞り込みなし。
 * 同じスメルをもう一度選ぶと解除する (ダッシュボードのトグル操作)。
 */
const [smellFilter, setSmellFilter] = createSignal<ProseSmellId | null>(null)
const toggleSmellFilter = (smell: ProseSmellId): void => {
  setSmellFilter((current) => (current === smell ? null : smell))
}
/**
 * 意図ラベルでの絞り込み。null は絞り込みなし。
 * 診断の ruleId が intent-registry に登録済みで、かつそのルールの全候補が
 * 指定された意図を持つ場合のみ表示する。
 */
const [intentFilter, setIntentFilter] = createSignal<RefactorIntent | null>(null)
/** Tab-memory only; deliberately never serialized to AppConfig or IndexedDB. */
const [ignoredByDocument, setIgnoredByDocument] = createSignal<Record<string, IgnoredDiagnostic[]>>({})
const ignoredForActiveDocument = (): readonly IgnoredDiagnostic[] => {
  const scope = documentIgnoreScope(activeWorkspaceId(), activeDocumentId())
  return scope === null ? [] : (ignoredByDocument()[scope] ?? [])
}

// NLP由来の診断（Simple PPDB等）。derived ブロックより前に宣言することで
// allDiagnostics メモ内での参照を安全にする。
// 計算時の revision と共に保持し、本文が変わった時点で無効化する
// (古い位置のまま診断を表示し続けない)。
interface NlpDiagnosticBatch {
  revision: number
  diagnostics: Diagnostic[]
}
const [nlpDiagnosticBatch, setNlpDiagnosticBatch] = createSignal<NlpDiagnosticBatch>({
  revision: -1,
  diagnostics: []
})
const nlpDiagnostics = (): Diagnostic[] => {
  const batch = nlpDiagnosticBatch()
  return batch.revision === revision() ? batch.diagnostics : []
}
const setNlpDiagnostics = (diagnostics: Diagnostic[]): void => {
  setNlpDiagnosticBatch({ revision: revision(), diagnostics })
}

const derived = createRoot(() => {
  const allDiagnostics = createMemo<Diagnostic[]>(() => {
    const rev = revision()
    const merged: Diagnostic[] = []
    for (const tier of ['fast', 'deep', 'idle'] as const) {
      const result = tierResults[tier]
      if (result !== undefined && result.revision === rev) merged.push(...result.diagnostics)
    }
    // NLP由来の診断（Simple PPDB等）も合流。revisionガードはController側で実施済み。
    merged.push(...nlpDiagnostics())
    return merged.sort((a, b) => a.start - b.start || a.end - b.end || a.ruleId.localeCompare(b.ruleId))
  })

  const diagnostics = createMemo<Diagnostic[]>(() => {
    const ignored = ignoredForActiveDocument()
    const text = documentText()
    return allDiagnostics().filter((item) => !isIgnoredDiagnostic(item, text, ignored))
  })

  const filteredDiagnostics = createMemo<Diagnostic[]>(() => {
    const smell = smellFilter()
    const intent = intentFilter()
    const text = documentText()
    const bySmell = smell === null
      ? diagnostics()
      : diagnostics().filter((d) => getProseSmellForRule(d.ruleId) === smell)
    const byIntent = intent === null
      ? bySmell
      : bySmell.filter((d) => {
          const candidates = fixCandidates(d)
          if (candidates.length === 0) return false
          const map = getIntentMapForRule(d.ruleId, text.slice(d.start, d.end), candidates)
          if (map === undefined) return false
          for (const c of candidates) {
            if (map.get(c) !== intent) return false
          }
          return true
        })
    const filter = severityFilter()
    if (filter === 'all') return byIntent
    return byIntent.filter((d) => d.severity === filter)
  })

  /** スメル・意図絞り込み後の深刻度別件数 (フィルタタブの表示と一致させる) */
  const filteredCounts = createMemo(() => {
    const smell = smellFilter()
    const intent = intentFilter()
    const text = documentText()
    const counts = { error: 0, warning: 0, info: 0 }
    for (const d of diagnostics()) {
      if (smell !== null && getProseSmellForRule(d.ruleId) !== smell) continue
      if (intent !== null) {
        const candidates = fixCandidates(d)
        if (candidates.length === 0) continue
        const map = getIntentMapForRule(d.ruleId, text.slice(d.start, d.end), candidates)
        if (map === undefined) continue
        let allMatch = true
        for (const c of candidates) {
          if (map.get(c) !== intent) { allMatch = false; break }
        }
        if (!allMatch) continue
      }
      counts[d.severity]++
    }
    return counts
  })

  const diagnosticCounts = createMemo(() => {
    const counts = { error: 0, warning: 0, info: 0, fixable: 0 }
    for (const d of diagnostics()) {
      counts[d.severity]++
      if (d.fixKind !== 'none' && d.replacement !== undefined) counts.fixable++
    }
    return counts
  })

  const activeRuleErrors = createMemo<RuleError[]>(() => {
    const rev = revision()
    const errors: RuleError[] = []
    const seen = new Set<string>()
    for (const tier of ['fast', 'deep', 'idle'] as const) {
      const result = tierResults[tier]
      if (result !== undefined && result.revision === rev) {
        for (const err of result.ruleErrors) {
          const key = `${err.ruleId}:${err.message}`
          if (!seen.has(key)) {
            seen.add(key)
            errors.push(err)
          }
        }
      }
    }
    return errors
  })

  const lastTimings = createMemo(() => {
    const rev = revision()
    return {
      fast: tierResults.fast?.revision === rev ? tierResults.fast.durationMs : undefined,
      deep: tierResults.deep?.revision === rev ? tierResults.deep.durationMs : undefined,
      idle: tierResults.idle?.revision === rev ? tierResults.idle.durationMs : undefined
    }
  })

  const documentMetrics = createMemo(() => {
    const text = documentText()
    if (!text) return { charCount: 0, lineCount: 0, sentenceCount: 0, paragraphCount: 0 }
    const lines = text.split('\n')
    const sentences = splitSentences(text).filter(s => isSubstantiveSentence(s.text))
    const paragraphs = lines.filter(l => l.trim().length > 0 && !/^\s*#{1,6}\s/.test(l) && !/^\s*[-*+]/.test(l))
    return {
      charCount: text.length,
      lineCount: lines.length,
      sentenceCount: sentences.length,
      paragraphCount: Math.max(1, paragraphs.length)
    }
  })

  return { allDiagnostics, diagnostics, filteredDiagnostics, filteredCounts, diagnosticCounts, activeRuleErrors, lastTimings, documentMetrics }
})
const { allDiagnostics, diagnostics, filteredDiagnostics, filteredCounts, diagnosticCounts, activeRuleErrors, lastTimings, documentMetrics } = derived

const [config, setConfigState] = createStore<AppConfig>(createDefaultConfig())
const [configLoaded, setConfigLoaded] = createSignal(false)

function setConfig(next: AppConfig): void {
  setConfigState({ ...next })
}

const [workspaceSummaries, setWorkspaceSummaries] = createSignal<WorkspaceSummary[]>([])
const [workspaceReady, setWorkspaceReady] = createSignal(false)
const [workspaceManagerOpen, setWorkspaceManagerOpen] = createSignal(false)
const [workspaceMutationPending, setWorkspaceMutationPending] = createSignal(false)
const [storageCapability, setStorageCapability] = createSignal<StorageCapability | undefined>(undefined)

const [morphTokens, setMorphTokens] = createSignal<readonly MorphToken[]>([])
const [nlpStatus, setNlpStatus] = createSignal<NlpStatus>('idle')
/** IME変換中は解析を遅延し、変換途中の文字列への誤指摘を避ける */
const [imeComposing, setImeComposing] = createSignal(false)

const [analysisStatus, setAnalysisStatus] = createSignal<AnalysisStatus>('idle')
const [workerStatus, setWorkerStatus] = createSignal<WorkerStatus>('starting')
const [workerErrorMessage, setWorkerErrorMessage] = createSignal<string | null>(null)
const [segmenterAvailable, setSegmenterAvailable] = createSignal<boolean>(true)
const [storageAvailable, setStorageAvailable] = createSignal<boolean>(true)

const [settingsOpen, setSettingsOpen] = createSignal(false)
const [panelOpen, setPanelOpen] = createSignal(true)
const [settingsTab, setSettingsTab] = createSignal<'rules' | 'ngwords' | 'terminology' | 'citation' | 'general'>(
  'rules'
)

export interface Toast {
  id: number
  kind: 'info' | 'success' | 'error' | 'warning'
  message: string
}
const [toasts, setToasts] = createSignal<Toast[]>([])
let toastId = 0

function pushToast(kind: Toast['kind'], message: string): void {
  const id = ++toastId
  setToasts((prev) => [...prev, { id, kind, message }])
  setTimeout(() => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, 4200)
}

export const appState = {
  documentText,
  documentName,
  docType,
  revision,
  setDocument: (text: string, name?: string, type?: DocumentType): void => {
    batch(() => {
      setDocumentText(text)
      if (name !== undefined) setDocumentName(name)
      if (type !== undefined) setDocType(type)
      setRevision((r) => r + 1)
    })
  },
  onDocumentEdited: (text: string): void => {
    // 本文と revision を不可分に更新する。片方だけが通知されると、
    // 旧revisionの診断が新本文へ適用されて範囲外エラーになる。
    batch(() => {
      setDocumentText(text)
      setRevision((r) => r + 1)
    })
    if (!imeComposing()) scheduleNlpAnalysis()
  },
  /** Reject in-flight lint results computed under the previous RuleProfile. */
  invalidateAnalysisForConfigChange: (): void => {
    batch(() => {
      setRevision((r) => r + 1)
      setSelectedDiagnosticId(null)
      setTierResults({ fast: undefined, deep: undefined, idle: undefined })
    })
  },
  documentSummaries,
  setDocumentSummaries: (values: DocumentSummary[]): void => {
    setDocumentSummaries(structuredClone(values))
  },
  activeDocumentId,
  setActiveDocumentId,
  documentLibraryReady,
  setDocumentLibraryReady,
  documentMutationPending,
  setDocumentMutationPending,
  documentSidebarOpen,
  setDocumentSidebarOpen,
  documentFilter,
  setDocumentFilter,

  historyOpen,
  setHistoryOpen,
  historyLoading,
  setHistoryLoading,
  historyMutationPending,
  setHistoryMutationPending,
  historyEntries,
  setHistoryEntries: (values: SnapshotSummary[]): void => {
    setHistoryEntries(structuredClone(values))
  },
  selectedHistorySnapshot,
  setSelectedHistorySnapshot: (value: DocumentSnapshot | undefined): void => {
    setSelectedHistorySnapshot(value === undefined ? undefined : structuredClone(value))
  },
  resetHistoryForDocumentContext: (): void => {
    setHistoryEntries([])
    setSelectedHistorySnapshot(undefined)
    setHistoryLoading(false)
  },

  diagnostics,
  allDiagnostics,
  filteredDiagnostics,
  filteredCounts,
  diagnosticCounts,
  ignoredForActiveDocument,
  /** Hydrate only a verified Local Library document's suppressions; replace (never merge) old state. */
  replaceIgnoredForDocument: (
    workspaceId: string, documentId: string, entries: readonly IgnoredDiagnostic[]
  ): void => {
    const scope = documentIgnoreScope(workspaceId, documentId)
    if (scope === null) return
    const unique = new Set(entries.map(e => e.key))
    if (entries.length > MAX_IGNORED_PER_DOCUMENT || unique.size !== entries.length) {
      throw new Error('Invalid document diagnostic ignore list')
    }
    setIgnoredByDocument(previous => ({ ...previous, [scope]: [...entries] }))
  },
  ignoreDiagnosticForCurrentDocument: (diagnostic: Diagnostic): boolean => {
    const scope = documentIgnoreScope(activeWorkspaceId(), activeDocumentId())
    if (scope === null) return false
    // UI callbacks from older analyses/documents must not create suppressions.
    const current = diagnostics().some(item =>
      item.id === diagnostic.id && item.ruleId === diagnostic.ruleId &&
      item.source === diagnostic.source && item.start === diagnostic.start && item.end === diagnostic.end
    )
    if (!current) return false
    const entry = createIgnoredDiagnostic(diagnostic, documentText())
    if (entry === null) return false
    const existing = ignoredByDocument()[scope] ?? []
    if (existing.length >= MAX_IGNORED_PER_DOCUMENT || existing.some(item => item.key === entry.key)) return false
    setIgnoredByDocument(previous => ({ ...previous, [scope]: [...existing, entry] }))
    setSelectedDiagnosticId(null)
    return true
  },
  restoreIgnoredForCurrentDocument: (key: string): boolean => {
    const scope = documentIgnoreScope(activeWorkspaceId(), activeDocumentId())
    if (scope === null) return false
    const current = ignoredByDocument()[scope] ?? []
    if (!current.some(item => item.key === key)) return false
    const next = current.filter(item => item.key !== key)
    setIgnoredByDocument(previous => {
      const result = { ...previous }
      if (next.length > 0) result[scope] = next
      else delete result[scope]
      return result
    })
    return true
  },
  clearIgnoredDocument: (workspaceId: string, documentId: string): void => {
    const scope = documentIgnoreScope(workspaceId, documentId)
    if (scope === null) return
    setIgnoredByDocument(previous => {
      if (!(scope in previous)) return previous
      const result = { ...previous }
      delete result[scope]
      return result
    })
  },
  clearIgnoredWorkspace: (workspaceId: string): void => {
    setIgnoredByDocument(previous => {
      const result = { ...previous }
      for (const scope of Object.keys(result)) {
        const decoded = JSON.parse(scope) as [string, string]
        if (decoded[0] === workspaceId) delete result[scope]
      }
      return result
    })
  },
  severityFilter,
  setSeverityFilter,
  smellFilter,
  setSmellFilter,
  toggleSmellFilter,
  intentFilter,
  setIntentFilter,
  selectedDiagnosticId,
  setSelectedDiagnosticId,
  activeRuleErrors,
  lastTimings,
  tierResults,
  applyWorkerResult: (tier: RuleTier, result: TierResult): void => {
    setTierResults(tier, result)
  },
  resetDiagnosticsForDocumentContext: (): void => {
    setSelectedDiagnosticId(null)
    setTierResults({ fast: undefined, deep: undefined, idle: undefined })
    setNlpDiagnosticBatch({ revision: -1, diagnostics: [] })
  },

  config,
  configLoaded,
  setConfigLoaded,
  loadConfigFrom(raw: unknown, options?: ValidateConfigOptions): { ok: boolean; error?: string } {
    try {
      const validated = validateAppConfig(raw, options)
      setConfig(validated)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  },
  updateConfig: (mutator: (draft: AppConfig) => void): void => {
    const current = unwrap(config)
    const next = structuredClone(current)
    mutator(next)
    const privacyChangeRequested =
      next.privacy.autoSave !== current.privacy.autoSave || next.privacy.privacyMode !== current.privacy.privacyMode
    // Workspace.storageMode is canonical in Phase 2B. Generic settings mutations cannot
    // change the compatibility privacy view; direct attempts are redirected to Workspace Manage.
    // IPADIC のライセンス同意はストレージ設定ではないため、この巻き戻しの対象外とする。
    next.privacy = {
      ...next.privacy,
      autoSave: current.privacy.autoSave,
      privacyMode: current.privacy.privacyMode
    }
    // 実行時の変更では未適用ルール (プリセット外) を保持する
    const validated = validateAppConfig(next, { mergePresetRules: false })
    setConfig(validated)
    if (privacyChangeRequested) setWorkspaceManagerOpen(true)
  },
  applyPreset: (presetId: PresetId): void => {
    const preset = getPreset(presetId)
    if (preset === undefined) return
    appState.updateConfig((draft) => {
      draft.rules = structuredClone(preset.rules)
      draft.citation = { ...preset.citation }
      draft.preset = presetId
    })
  },

  addNgWord: (entry: NgWordEntry): void => {
    appState.updateConfig((d) => {
      d.ngWords.push(entry)
    })
  },
  removeNgWord: (id: string): void => {
    appState.updateConfig((d) => {
      d.ngWords = d.ngWords.filter((e) => e.id !== id)
    })
  },
  addTerm: (entry: TermEntry): void => {
    appState.updateConfig((d) => {
      d.terminology.push(entry)
    })
  },
  removeTerm: (id: string): void => {
    appState.updateConfig((d) => {
      d.terminology = d.terminology.filter((e) => e.id !== id)
    })
  },
  setTheme: (theme: ThemeMode): void => {
    appState.updateConfig((d) => {
      d.theme = theme
    })
  },

  workspaceSummaries,
  setWorkspaceSummaries: (values: WorkspaceSummary[]): void => {
    setWorkspaceSummaries(structuredClone(values))
  },
  activeWorkspaceId,
  setActiveWorkspaceId,
  workspaceReady,
  setWorkspaceReady,
  workspaceManagerOpen,
  setWorkspaceManagerOpen,
  workspaceMutationPending,
  setWorkspaceMutationPending,
  storageCapability,
  setStorageCapability,

  morphTokens,
  setMorphTokens,
  nlpStatus,
  setNlpStatus,
  imeComposing,
  setImeComposing,
  nlpDiagnostics,
  setNlpDiagnostics,

  analysisStatus,
  setAnalysisStatus,
  workerStatus,
  setWorkerStatus,
  workerErrorMessage,
  setWorkerErrorMessage,
  segmenterAvailable,
  setSegmenterAvailable,
  storageAvailable,
  setStorageAvailable,

  settingsOpen,
  setSettingsOpen,
  panelOpen,
  setPanelOpen,
  settingsTab,
  setSettingsTab,

  toasts,
  pushToast,

  documentMetrics
}

function unwrap(store: AppConfig): AppConfig {
  return JSON.parse(JSON.stringify(store)) as AppConfig
}

export type AppState = typeof appState
