/**
 * DiagnosticsPanel — 仕様書 §9.1 Diagnostics Panel
 *
 * 表示: Error/Warning/Info件数 / rule ID / message / line・column / Fix有無
 * - 診断クリックで該当箇所へジャンプ
 * - Quick Fixボタンで修正適用
 * - severityは色だけでなく icon (✕ ! i) とラベルで区別 (§43)
 * - ルール実行エラー (§41) も表示
 */

import { For, Show, createMemo, createSignal } from 'solid-js'
import type { Diagnostic } from '../core/types'
import { diffTexts } from '../core/text/diff'
import { fixCandidates, planSafeFixes } from '../core/diagnostic-fixes'
import { appState } from '../state/app-state'
import { allowDiagnosticSpelling, applyAllSafeFixes, ignoreDiagnosticForDocument, restoreDocumentDiagnostic, jumpToDiagnostic, quickFixCandidate, stepDiagnostic } from '../state/actions'
import { createIgnoredDiagnostic } from '../state/ignored-diagnostics'
import { getProseSmellForRule, PROSE_SMELL_META } from '../core/rules/smell-mapping'
import { describeDiagnostic } from '../core/diagnostic-insight'
import type { RewriteEvaluation } from '../core/rewrite/evaluate'
import { rankRewriteCandidates } from '../core/rewrite/ranking'
import { INTENT_LABELS, type RefactorIntent } from '../core/refactor/types'
import { getIntentMapForRule } from '../core/refactor/intent-registry'
import { currentSyntaxView, activeSyntaxProviderId } from '../state/syntax-analysis'

const SEVERITY_META: Record<string, { icon: string; label: string }> = {
  error: { icon: '✕', label: 'Error' },
  warning: { icon: '!', label: 'Warning' },
  info: { icon: 'i', label: 'Info' }
}

const FIX_LABEL: Record<string, string> = {
  safe: 'Safe Fix',
  suggestion: 'Suggestion',
  none: ''
}

const CANDIDATE_STATUS_LABEL: Record<RewriteEvaluation['status'], string> = {
  pass: '安全',
  warn: '要確認',
  reject: '適用不可'
}

const PASS_EVALUATION: RewriteEvaluation = { status: 'pass', reasons: [], score: 100, checks: [] }

export function DiagnosticsPanel() {
  const counts = () => appState.filteredCounts()
  const filter = () => appState.severityFilter()
  const smell = () => appState.smellFilter()
  const intent = () => appState.intentFilter()
  const diagnostics = () => appState.filteredDiagnostics()
  const ruleErrors = () => appState.activeRuleErrors()
  const ignored = () => appState.ignoredForActiveDocument()
  const durable = () => appState.workspaceSummaries().some(w =>
    w.id === appState.activeWorkspaceId() && w.storageMode === 'local-library'
  ) && appState.storageAvailable()

  const filterTabs = createMemo(() => [
    { key: 'all' as const, label: 'すべて', count: counts().error + counts().warning + counts().info },
    { key: 'error' as const, label: 'Error', count: counts().error },
    { key: 'warning' as const, label: 'Warning', count: counts().warning },
    { key: 'info' as const, label: 'Info', count: counts().info }
  ])
  /** 表示中の診断に含まれる Safe Fix の数 (重なりは planSafeFixes と同じ基準で間引く) */
  const safeFixCount = createMemo(() => planSafeFixes(diagnostics()).length)

  return (
    <aside class="diagnostics-panel" aria-label="診断パネル">
      <div class="panel-header">
        <div class="panel-header-top">
          <h2 class="panel-title">診断</h2>
          <div class="diagnostic-nav" role="group" aria-label="診断の移動">
            <button
              type="button"
              class="diagnostic-nav-button"
              disabled={diagnostics().length === 0}
              aria-label="前の診断へ移動"
              title="前の診断へ移動 (Shift+F8)"
              onClick={() => stepDiagnostic('prev')}
            >
              ↑ 前へ
            </button>
            <button
              type="button"
              class="diagnostic-nav-button"
              disabled={diagnostics().length === 0}
              aria-label="次の診断へ移動"
              title="次の診断へ移動 (F8)"
              onClick={() => stepDiagnostic('next')}
            >
              ↓ 次へ
            </button>
          </div>
        </div>
        <div class="filter-tabs" role="tablist" aria-label="深刻度で絞り込み">
          <For each={filterTabs()}>
            {(tab) => (
              <button
                type="button"
                role="tab"
                aria-selected={filter() === tab.key}
                class={`filter-tab ${filter() === tab.key ? 'active' : ''}`}
                onClick={() => appState.setSeverityFilter(tab.key)}
              >
                {tab.label} ({tab.count})
              </button>
            )}
          </For>
          <select
            class="intent-filter-select"
            value={intent() ?? ''}
            onChange={(e) => {
              const v = e.currentTarget.value
              appState.setIntentFilter(v === '' ? null : v as RefactorIntent)
            }}
            aria-label="意図ラベルで絞り込み"
            title="候補の意図ラベルで診断を絞り込みます"
          >
            <option value="">意図で絞り込み…</option>
            <For each={Object.entries(INTENT_LABELS) as Array<[RefactorIntent, string]>}>
              {([key, label]) => (
                <option value={key}>{label}</option>
              )}
            </For>
          </select>
        </div>
        <Show when={smell() !== null || intent() !== null}>
          <div class="active-filter-row">
            <Show when={smell() !== null}>
              <>
                <span class="active-filter-label">スメルで絞り込み中:</span>
                <button
                  type="button"
                  class="filter-chip"
                  title="クリックで絞り込みを解除"
                  aria-label={`「${PROSE_SMELL_META[smell()!].label}」の絞り込みを解除`}
                  onClick={() => appState.setSmellFilter(null)}
                >
                  {PROSE_SMELL_META[smell()!].label}
                  <span aria-hidden="true">✕</span>
                </button>
              </>
            </Show>
            <Show when={intent() !== null}>
              <>
                <span class="active-filter-label">意図で絞り込み中:</span>
                <button
                  type="button"
                  class="filter-chip"
                  title="クリックで絞り込みを解除"
                  aria-label={`「${INTENT_LABELS[intent()!]}」の絞り込みを解除`}
                  onClick={() => appState.setIntentFilter(null)}
                >
                  {INTENT_LABELS[intent()!]}
                  <span aria-hidden="true">✕</span>
                </button>
              </>
            </Show>
          </div>
        </Show>
        <Show when={safeFixCount() > 0}>
          <div class="bulk-fix-row">
            <button
              type="button"
              class="btn btn-small btn-fix"
              title="表示中の診断に含まれる Safe Fix をまとめて適用します (重なる修正は先勝ち)"
              onClick={() => applyAllSafeFixes()}
            >
              Safe Fix をすべて適用 ({safeFixCount()})
            </button>
          </div>
        </Show>
      </div>

      <Show when={ruleErrors().length > 0}>
        <div class="rule-errors" role="alert">
          <p class="rule-errors-title">一部のルールでエラーが発生しました (§41: 他ルールは継続):</p>
          <For each={ruleErrors()}>
            {(err) => (
              <p class="rule-error-item">
                <code>{err.ruleId}</code>: {err.message}
              </p>
            )}
          </For>
        </div>
      </Show>

      <Show when={currentSyntaxView() !== null}>
        <SyntaxViewCard view={currentSyntaxView()!} providerId={activeSyntaxProviderId()} />
      </Show>
      <div class="diagnostic-list" role="list" aria-label="診断リスト">
        <Show
          when={diagnostics().length > 0}
          fallback={
            <p class="panel-empty" role="status">
              {smell() !== null ? 'このスメルに該当する診断はありません。' : '診断はありません。'}
            </p>
          }
        >
          <For each={diagnostics()}>
            {(d: Diagnostic) => (
              <div
                role="listitem"
                tabindex="0"
                aria-current={appState.selectedDiagnosticId() === d.id ? 'true' : undefined}
                class={`diagnostic-item severity-${d.severity} ${appState.selectedDiagnosticId() === d.id ? 'selected' : ''}`}
                onClick={() => jumpToDiagnostic(d)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  jumpToDiagnostic(d)
                }}
              >
                <span class={`severity-badge severity-${d.severity}`} title={SEVERITY_META[d.severity].label}>
                  <span aria-hidden="true">{SEVERITY_META[d.severity].icon}</span>
                  <span class="severity-label">{SEVERITY_META[d.severity].label}</span>
                </span>
                <div class="diagnostic-body">
                  <p class="diagnostic-message">{d.message}</p>
                  <p class="diagnostic-meta">
                    <code class="rule-id">{d.ruleId}</code>
                    <span class="position">
                      行 {d.line} : 列 {d.column}
                    </span>
                    <Show when={d.source !== 'core'}>
                      <span class="source-badge">{d.source === 'textlint' ? 'textlint' : 'user'}</span>
                    </Show>
                    <Show when={d.fixKind !== 'none' && d.replacement !== undefined}>
                      <span class={`fix-badge fix-${d.fixKind}`}>{FIX_LABEL[d.fixKind]}</span>
                    </Show>
                    <Show when={getProseSmellForRule(d.ruleId) !== undefined}>
                      <span class={`smell-badge smell-${getProseSmellForRule(d.ruleId)}`} title={PROSE_SMELL_META[getProseSmellForRule(d.ruleId)!].description}>
                        {PROSE_SMELL_META[getProseSmellForRule(d.ruleId)!].label}
                      </span>
                    </Show>
                  </p>
                  <DiagnosticInsight diagnostic={d} />
                  <Show when={(d.replacement !== undefined || (d.alternatives !== undefined && d.alternatives.length > 0)) && d.fixKind !== 'none'}>
                    <AlternativePicker diagnostic={d} />
                  </Show>
                  <Show when={appState.activeDocumentId() !== undefined &&
                    createIgnoredDiagnostic(d, appState.documentText()) !== null}>
                    <button
                      type="button"
                      class="btn btn-small"
                      title={durable()
                        ? "この文書で同じルール・文字列の警告を無視（このブラウザのLocal Libraryに保存）"
                        : "この文書で同じルール・文字列の警告を無視（タブ内のみ）"}
                      onClick={(e) => {
                        e.stopPropagation()
                        ignoreDiagnosticForDocument(d)
                      }}
                    >
                      この文書で同じ警告を無視
                    </button>
                  </Show>
                  <Show when={d.ruleId === 'wording/common-typo' && d.fixKind === 'suggestion'}>
                    <button
                      type="button"
                      class="btn btn-small"
                      title="この表記を用語集の正式表記として登録し、今後の同じ誤字警告を抑制します"
                      onClick={(e) => {
                        e.stopPropagation()
                        allowDiagnosticSpelling(d)
                      }}
                    >
                      この表記を許可
                    </button>
                  </Show>
                </div>
              </div>
            )}
          </For>
        </Show>
      </div>
      <Show when={ignored().length > 0}>
        <section class="diagnostic-ignored" aria-label="この文書で無視した警告">
          <h3 class="panel-title">この文書で無視中（{ignored().length}件）</h3>
          <p class="settings-note">
            {durable()
              ? 'Local Library：無視したルール名・対象文字列をこのブラウザのIndexedDBに保存します。文書削除やPrivate Sessionへの変更で消去します。'
              : 'Private Session：このタブ内だけの設定です。再読み込み後は無視を解除します。'}
          </p>
          <ul class="entry-list">
            <For each={ignored()}>
              {(item) => (
                <li class="entry-item">
                  <code>{item.ruleId}</code>
                  <span class="position">「{item.excerpt}」</span>
                  <button
                    type="button"
                    class="btn btn-small"
                    aria-label={`「${item.excerpt}」の無視を解除`}
                    onClick={() => restoreDocumentDiagnostic(item.key)}
                  >
                    再表示
                  </button>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
    </aside>
  )
}

/** 問題の種類・読み手への影響・改善の効果・意味変更リスクを段階的に表示する */
function DiagnosticInsight(props: { diagnostic: Diagnostic }) {
  const insight = describeDiagnostic(props.diagnostic)
  return (
    <details class="diagnostic-insight" onClick={(e) => e.stopPropagation()}>
      <summary>問題の詳細（種類・影響・改善のヒント）</summary>
      <dl class="diagnostic-insight-list">
        <div>
          <dt>種類</dt>
          <dd>{insight.category}</dd>
        </div>
        <div>
          <dt>読み手への影響</dt>
          <dd>{insight.impact}</dd>
        </div>
        <div>
          <dt>改善の効果</dt>
          <dd>{insight.effect}</dd>
        </div>
        <div>
          <dt>意味変更リスク</dt>
          <dd>{insight.semanticRiskLabel}</dd>
        </div>
        <div>
          <dt>信頼度</dt>
          <dd>{insight.confidenceLabel}</dd>
        </div>
      </dl>
    </details>
  )
}

/** 複数候補がある場合は評価スコア順のピッカーUIを表示、なければ単一候補のFixボタンを表示 */
function AlternativePicker(props: { diagnostic: Diagnostic }) {
  const d = props.diagnostic
  /** 第一候補 (replacement) を含む全候補 */
  const candidates = (): string[] => fixCandidates(d)
  const [preferredIndex, setPreferredIndex] = createSignal<number | null>(null)
  /** 修正対象範囲の原文 */
  const original = (): string => appState.documentText().slice(d.start, d.end)
  /** 候補テキスト → 意図ラベルのマップ（ルールが提供する場合のみ） */
  const intentMap = createMemo(() => getIntentMapForRule(d.ruleId, original(), candidates()))
  /** 評価スコア降順の候補一覧 (同点は元の候補順) */
  const ranked = createMemo(() => rankRewriteCandidates(original(), candidates(), {
    ruleId: d.ruleId,
    intentMap: intentMap() ?? undefined
  }))
  /** 選択中の候補。未選択ならスコア最上位を選ぶ */
  const selectedEntry = createMemo(() => {
    const list = ranked()
    const index = preferredIndex()
    return (index === null ? undefined : list.find((entry) => entry.index === index)) ?? list[0]
  })
  /** 選択中の修正候補 (ピッカーの表示と差分の両方に使う) */
  const selected = (): string => selectedEntry()?.candidate ?? ''
  /** 保護要素・否定・条件などの安全評価 */
  const evaluation = (): RewriteEvaluation => selectedEntry()?.evaluation ?? PASS_EVALUATION
  const blocked = (): boolean => evaluation().status === 'reject'
  /** 選択中候補の意図ラベル（候補メタデータ優先、なければルール推定） */
  const intentLabel = createMemo(() => {
    const entry = selectedEntry()
    const intent = entry?.intent
    if (intent !== undefined) return INTENT_LABELS[intent] ?? null
    // フォールバック: ルール単位推定は廃止し、メタデータなしなら非表示
    return null
  })

  return (
    <>
    <div class="diagnostic-fix-preview">
      <span class="fix-arrow" aria-label="修正候補">→</span>
      <Show
        when={candidates().length > 1}
        fallback={
          <>
            <code class="fix-replacement">{candidates()[0] === '' ? '(削除)' : candidates()[0]}</code>
            <button
              type="button"
              class="btn btn-small btn-fix"
              disabled={blocked()}
              onClick={(e) => {
                e.stopPropagation()
                quickFixCandidate(d, 0)
              }}
              title={blocked() ? '保護要素が失われるため適用できません' : 'この修正を適用'}
            >
              修正
            </button>
          </>
        }
      >
        <select
          class="fix-alternative-select"
          value={selectedEntry()?.index ?? 0}
          onChange={(e) => setPreferredIndex(Number(e.currentTarget.value))}
          onClick={(e) => e.stopPropagation()}
          aria-label="修正候補を選択"
        >
          <For each={ranked()}>
            {(entry) => (
              <option value={entry.index}>
                {entry.candidate === '' ? '(削除)' : entry.candidate}
                （{CANDIDATE_STATUS_LABEL[entry.evaluation.status]}
                {entry.intent ? ` / ${INTENT_LABELS[entry.intent]}` : ''}）
              </option>
            )}
          </For>
        </select>
        <button
          type="button"
          class="btn btn-small btn-fix"
          disabled={blocked()}
          onClick={(e) => {
            e.stopPropagation()
            quickFixCandidate(d, selectedEntry()?.index ?? 0)
          }}
          title={blocked() ? '保護要素が失われるため適用できません' : '選択した修正を適用'}
        >
          修正
        </button>
      </Show>
      <Show when={selectedEntry() !== undefined}>
        <span
          class={`candidate-status candidate-status-${evaluation().status}`}
          title={`評価スコア: ${evaluation().score}`}
        >
          {CANDIDATE_STATUS_LABEL[evaluation().status]}
        </span>
        <Show when={intentLabel()}>
          <span class="candidate-intent" title="この候補の意図">
            {intentLabel()}
          </span>
        </Show>
      </Show>
    </div>
    <Show when={evaluation().status !== 'pass'}>
      <p class={`rewrite-eval rewrite-eval-${evaluation().status}`} role="status">
        {blocked() ? '適用できません: ' : '確認が必要です: '}
        {evaluation().reasons.join(' / ')}
      </p>
    </Show>
    <Show when={candidates().length > 0}>
      <details class="diagnostic-diff">
        <summary onClick={(e) => e.stopPropagation()}>変更前後の比較</summary>
        <DiffPreview before={original()} after={selected()} />
      </details>
    </Show>
    </>
  )
}

/** 構文ビューのカード表示。選択中の文の節・条件・主語候補を表示する */
function SyntaxViewCard(props: { view: import('../core/syntax/types').SyntaxView; providerId: string }) {
  const CLAUSE_TYPE_LABEL: Record<string, string> = {
    main: '主節',
    subordinate: '従属節',
    conditional: '条件節',
    relative: '連体修飾節'
  }
  const CONDITION_KIND_LABEL: Record<string, string> = {
    if: '条件（もし〜なら）',
    unless: '除外（〜以外）',
    when: '時（〜とき）',
    while: '並行（〜ながら）',
    because: '理由（〜ので）',
    although: '逆接（〜けれども）'
  }
  return (
    <div class="syntax-view-card" aria-label="構文解析結果">
      <div class="syntax-view-header">
        <h3>構文構造</h3>
        <span class="syntax-provider-badge" title={`Provider: ${props.providerId}`}>{props.providerId}</span>
      </div>
      <Show when={props.view.clauses.length > 0}>
        <div class="syntax-section">
          <h4>節構造</h4>
          <ul class="syntax-clause-list">
            <For each={props.view.clauses}>
              {(clause) => (
                <li class={`syntax-clause syntax-clause-${clause.type}`}>
                  <span class="syntax-clause-type">{CLAUSE_TYPE_LABEL[clause.type] ?? clause.type}</span>
                  <span class="syntax-clause-text">{clause.text}</span>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={props.view.conditions.length > 0}>
        <div class="syntax-section">
          <h4>条件表現</h4>
          <ul class="syntax-condition-list">
            <For each={props.view.conditions}>
              {(cond) => (
                <li class="syntax-condition">
                  <span class="syntax-condition-kind">{CONDITION_KIND_LABEL[cond.kind] ?? cond.kind}</span>
                  <span class="syntax-condition-text">{cond.text}</span>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={props.view.subjectCandidates.length > 0}>
        <div class="syntax-section">
          <h4>主語候補</h4>
          <ul class="syntax-subject-list">
            <For each={props.view.subjectCandidates}>
              {(subj) => (
                <li class="syntax-subject">
                  <span class="syntax-subject-text">{subj.text}</span>
                  <span class="syntax-subject-confidence" title={`信頼度: ${Math.round(subj.confidence * 100)}%`}>
                    ({Math.round(subj.confidence * 100)}%)
                  </span>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
    </div>
  )
}

/** 原文と修正候補のインライン差分 (削除は del、追加は ins で意味を伝える) */
function DiffPreview(props: { before: string; after: string }) {
  const segments = createMemo(() => diffTexts(props.before, props.after))
  return (
    <div class="diff-view" aria-label="変更前後の差分">
      <For each={segments()}>
        {(segment) =>
          segment.type === 'equal' ? (
            <span class="diff-equal">{segment.text}</span>
          ) : segment.type === 'delete' ? (
            <del class="diff-delete">{segment.text}</del>
          ) : (
            <ins class="diff-insert">{segment.text}</ins>
          )
        }
      </For>
    </div>
  )
}
