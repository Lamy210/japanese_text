/**
 * MetricsDashboard — 文章改善ダッシュボード
 *
 * エディタ右側に表示される改善メトリクスパネル。
 * 基本統計・複雑度・冗長度・全体評価をリアクティブに表示する。
 */

import { createMemo, For, Show } from 'solid-js'
import { appState } from '../state/app-state'
import { averageComplexityFactors, mostComplexSentences } from '../core/metrics/sentence-complexity'
import { scheduleComplexityAnalysis, complexityText, complexityResult } from '../state/complexity-analysis'
import { scheduleDiscourseAnalysis, discourseResult } from '../state/discourse-analysis'
import {
  analyzeCognitiveLoad,
  cognitiveLoadLevelLabel
} from '../core/metrics/cognitive-load'
import { countProseSmells } from '../core/metrics/prose-smells'
import { getProseSmellForRule, PROSE_SMELL_META } from '../core/rules/smell-mapping'
import { jumpToPosition } from '../editor/editor-adapter'
import '../styles/metrics-dashboard.css'

/** 長い文を一覧表示用に切り詰める */
function truncate(text: string, max: number): string {
  const trimmed = text.trim()
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}…`
}

export function MetricsDashboard() {
  // 複雑性計算は EditorPane の Gutter と共有ストアで1回だけ実行する。
  // この memo は documentText の変更を検知してデバウンス予約するためだけに存在する。
  const textTracker = createMemo(() => {
    const text = appState.documentText()
    scheduleComplexityAnalysis(text)
    return text
  })

  // 談話解析（段落類似度）の予約。NLPトークンが更新されたらデバウンスして計算する。
  // 参照等価でスキップするため、同じ Snapshot 由来のトークンでは再計算されない。
  const tokenTracker = createMemo(() => {
    const nextTokens = appState.morphTokens()
    scheduleDiscourseAnalysis(nextTokens)
    return nextTokens
  })

  // 基本統計
  const basicStats = () => appState.documentMetrics()

  // 複雑度集計
  const complexitySummary = createMemo(() => {
    const results = complexityResult()
    if (results.length === 0) {
      return {
        avgScore: 0,
        maxScore: 0,
        counts: { simple: 0, moderate: 0, complex: 0, 'very-complex': 0 },
        total: 0,
      }
    }
    let sum = 0
    let max = 0
    const counts = { simple: 0, moderate: 0, complex: 0, 'very-complex': 0 }
    for (const r of results) {
      sum += r.score
      if (r.score > max) max = r.score
      counts[r.level]++
    }
    return {
      avgScore: sum / results.length,
      maxScore: max,
      counts,
      total: results.length,
    }
  })

  // 因子の平均（何が複雑さに効いているかの内訳）
  const factorAverages = createMemo(() => averageComplexityFactors(complexityResult()))

  // スコア上位の文（どこを直すかの候補）
  const topSentences = createMemo(() => mostComplexSentences(complexityResult()))

  // 多次元の認知負荷（文の複雑度と現在の診断から推定する）
  const cognitiveLoad = createMemo(() =>
    analyzeCognitiveLoad({
      text: complexityText(),
      sentences: complexityResult(),
      diagnostics: appState.diagnostics()
    })
  )

  /** 指定オフセットの行番号（1始まり）。計算に使ったテキスト基準なので結果とずれない */
  const lineOf = (start: number): number => complexityText().slice(0, start).split('\n').length

  // 冗長度
  const redundancyStats = createMemo(() => {
    const counts = appState.diagnosticCounts()
    const diags = appState.diagnostics()
    // 冗長表現のSmellに分類される診断だけを数える
    // (wordingカテゴリ全体には用語統一・NGワード等が含まれるため)
    const redundancyDiags = diags.filter(
      (d) => getProseSmellForRule(d.ruleId) === 'redundant-expression'
    )
    const fixable = redundancyDiags.filter(
      (d) => d.fixKind !== 'none' && d.replacement !== undefined
    ).length
    return {
      redundancyCount: redundancyDiags.length,
      fixableCount: fixable,
      suggestionCount: counts.fixable,
    }
  })

  // Smell内訳（診断をSmell別に集計し、件数の多い順に表示する）
  const smellSummary = createMemo(() => countProseSmells(appState.diagnostics().map((d) => d.ruleId)))

  // 全体評価（暫定: 平均複雑度スコアの逆数ベース 0-100）
  const overallReadability = createMemo(() => {
    const avg = complexitySummary().avgScore
    if (avg === 0) return 100
    // スコア10で0点、スコア0で100点の線形補間
    return Math.max(0, Math.round((1 - avg / 10) * 100))
  })

  // バーチャート用パーセント
  const barPercents = createMemo(() => {
    const s = complexitySummary()
    const total = s.total || 1
    return {
      simple: (s.counts.simple / total) * 100,
      moderate: (s.counts.moderate / total) * 100,
      complex: (s.counts.complex / total) * 100,
      veryComplex: (s.counts['very-complex'] / total) * 100,
    }
  })

  // バーチャートの読み上げ用要約（色だけに依存しない）
  const complexityBarLabel = createMemo(() => {
    const c = complexitySummary().counts
    return `複雑度の内訳: 単純 ${c.simple}文、やや複雑 ${c.moderate}文、複雑 ${c.complex}文、非常に複雑 ${c['very-complex']}文`
  })

  // textTracker/tokenTracker を参照して memo の依存関係を確立
  void textTracker()
  void tokenTracker()

  return (
    <aside class="metrics-dashboard" aria-label="文章改善ダッシュボード">
      <div class="panel-header">
        <h2 class="panel-title">改善メトリクス</h2>
      </div>

      {/* 基本統計 */}
      <section class="metrics-section">
        <h3>基本統計</h3>
        <dl class="metrics-grid">
          <div class="metric-item">
            <dt>文字数</dt>
            <dd>{basicStats().charCount.toLocaleString('ja-JP')}</dd>
          </div>
          <div class="metric-item">
            <dt>行数</dt>
            <dd>{basicStats().lineCount.toLocaleString('ja-JP')}</dd>
          </div>
          <div class="metric-item">
            <dt>文数</dt>
            <dd>{basicStats().sentenceCount.toLocaleString('ja-JP')}</dd>
          </div>
          <div class="metric-item">
            <dt>段落数</dt>
            <dd>{basicStats().paragraphCount.toLocaleString('ja-JP')}</dd>
          </div>
        </dl>
      </section>

      {/* 複雑度 */}
      <section class="metrics-section">
        <h3>複雑度</h3>
        <div class="complexity-bars" role="img" aria-label={complexityBarLabel()}>
          <div class="bar simple" style={{ width: `${barPercents().simple}%` }} aria-hidden="true" />
          <div class="bar moderate" style={{ width: `${barPercents().moderate}%` }} aria-hidden="true" />
          <div class="bar complex" style={{ width: `${barPercents().complex}%` }} aria-hidden="true" />
          <div class="bar very-complex" style={{ width: `${barPercents().veryComplex}%` }} aria-hidden="true" />
        </div>
        <p class="metrics-detail">
          平均: {complexitySummary().avgScore.toFixed(1)} / 最大: {complexitySummary().maxScore.toFixed(1)}
        </p>
        <dl class="metrics-grid" style={{ 'margin-top': '8px' }}>
          <div class="metric-item">
            <dt>単純</dt>
            <dd>{complexitySummary().counts.simple}</dd>
          </div>
          <div class="metric-item">
            <dt>やや複雑</dt>
            <dd>{complexitySummary().counts.moderate}</dd>
          </div>
          <div class="metric-item">
            <dt>複雑</dt>
            <dd>{complexitySummary().counts.complex}</dd>
          </div>
          <div class="metric-item">
            <dt>非常に複雑</dt>
            <dd>{complexitySummary().counts['very-complex']}</dd>
          </div>
        </dl>
        <dl class="metrics-grid" style={{ 'margin-top': '8px' }}>
          <div class="metric-item">
            <dt>平均文長</dt>
            <dd>{factorAverages().length.toFixed(1)}</dd>
          </div>
          <div class="metric-item">
            <dt>読点</dt>
            <dd>{factorAverages().commaCount.toFixed(1)}</dd>
          </div>
          <div class="metric-item">
            <dt>述語</dt>
            <dd>{factorAverages().predicateCount.toFixed(1)}</dd>
          </div>
          <div class="metric-item">
            <dt>節</dt>
            <dd>{factorAverages().clauseCount.toFixed(1)}</dd>
          </div>
          <div class="metric-item">
            <dt>括弧</dt>
            <dd>{factorAverages().parenthesisCount.toFixed(1)}</dd>
          </div>
        </dl>
        <Show when={topSentences().length > 0}>
          <div class="complexity-top">
            <h4>複雑な文</h4>
            <ol>
              <For each={topSentences()}>
                {(s) => (
                  <li class={`complexity-top-item ${s.level}`}>
                    <button
                      type="button"
                      class="complexity-top-jump"
                      title={`${s.text.trim()}（クリックでエディタの該当箇所へ移動）`}
                      onClick={() => jumpToPosition(s.start, s.end)}
                    >
                      <span class="complexity-top-score">{s.score.toFixed(1)}</span>
                      <span class="complexity-top-line">L{lineOf(s.start)}</span>
                      <span class="complexity-top-text">{truncate(s.text, 40)}</span>
                    </button>
                  </li>
                )}
              </For>
            </ol>
          </div>
        </Show>
      </section>

      {/* 認知負荷 (多次元) */}
      <section class="metrics-section">
        <h3>認知負荷</h3>
        <p class="metrics-detail">
          文章の特徴から推定した負荷因子です（直接測定ではありません）。高い次元の原因から確認してください。
        </p>
        <ul class="cognitive-load-list">
          <For each={cognitiveLoad().dimensions}>
            {(dimension) => (
              <li class={`cognitive-load-item level-${dimension.level}`}>
                <div class="cognitive-load-head">
                  <span class="cognitive-load-label">{dimension.label}</span>
                  <span class="cognitive-load-score">
                    <span class="cognitive-load-level" aria-hidden="true">
                      {cognitiveLoadLevelLabel(dimension.level)}
                    </span>
                    {dimension.score}
                  </span>
                </div>
                <div
                  class="cognitive-load-meter"
                  role="meter"
                  aria-label={`${dimension.label} ${dimension.score}`}
                  aria-valuemin="0"
                  aria-valuemax="100"
                  aria-valuenow={dimension.score}
                >
                  <div class="cognitive-load-meter-fill" style={{ width: `${dimension.score}%` }} />
                </div>
                <Show
                  when={dimension.drivers.length > 0}
                  fallback={<p class="cognitive-load-driver">目立った要因はありません</p>}
                >
                  <p class="cognitive-load-driver">
                    主な要因: {dimension.drivers[0]!.label}（{dimension.drivers[0]!.detail}）
                  </p>
                  <Show when={dimension.drivers.length > 1}>
                    <details class="cognitive-load-details">
                      <summary>要因の内訳（{dimension.drivers.length}件）</summary>
                      <ul>
                        <For each={dimension.drivers}>
                          {(driver) => (
                            <li>
                              {driver.label}: {driver.detail}（+{driver.points}）
                            </li>
                          )}
                        </For>
                      </ul>
                    </details>
                  </Show>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </section>

      {/* 冗長度 */}
      <section class="metrics-section">
        <h3>冗長度</h3>
        <dl class="metrics-grid">
          <div class="metric-item">
            <dt>冗長表現</dt>
            <dd>{redundancyStats().redundancyCount}</dd>
          </div>
          <div class="metric-item">
            <dt>修正可能</dt>
            <dd>{redundancyStats().fixableCount}</dd>
          </div>
          <div class="metric-item">
            <dt>Suggestion</dt>
            <dd>{redundancyStats().suggestionCount}</dd>
          </div>
        </dl>
      </section>

      {/* 談話 */}
      <section class="metrics-section">
        <h3>
          談話
          <span class="provisional-badge">暫定</span>
        </h3>
        <p class="metrics-detail">
          隣接段落間の内容語重複率に基づく話題変化の指標です。係り受け解析を用いない表層ヒューリスティックのため、精度は限定的です。
        </p>
        <Show
          when={discourseResult() !== null}
          fallback={<p class="metrics-detail">段落類似度の計算待ち、または対象段落がありません。</p>}
        >
          <dl class="metrics-grid">
            <div class="metric-item">
              <dt>話題急転</dt>
              <dd>{discourseResult()!.abruptCount}</dd>
            </div>
            <div class="metric-item">
              <dt>重複説明</dt>
              <dd>{discourseResult()!.repetitiveCount}</dd>
            </div>
          </dl>
        </Show>
      </section>

      {/* スメル内訳 */}
      <section class="metrics-section">
        <h3>スメル内訳</h3>
        <Show
          when={smellSummary().length > 0}
          fallback={<p class="metrics-detail">検出されたスメルはありません</p>}
        >
          <ul class="smell-summary-list">
            <For each={smellSummary()}>
              {(entry) => (
                <li>
                  <button
                    type="button"
                    class={`smell-summary-item ${appState.smellFilter() === entry.smell ? 'active' : ''}`}
                    aria-pressed={appState.smellFilter() === entry.smell}
                    title={`${PROSE_SMELL_META[entry.smell].description}（クリックで診断を絞り込み）`}
                    onClick={() => appState.toggleSmellFilter(entry.smell)}
                  >
                    <span class="smell-label">{PROSE_SMELL_META[entry.smell].label}</span>
                    <span class="smell-count">{entry.count}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>

      {/* 全体評価 */}
      <section class="metrics-section">
        <h3>全体評価</h3>
        <dl class="metrics-grid">
          <div class="metric-item">
            <dt>リーダビリティ</dt>
            <dd>
              {overallReadability()}
              <span class="provisional-badge">暫定</span>
            </dd>
          </div>
        </dl>
        <p class="metrics-detail">平均複雑度の逆数ベースの参考値です。文章の良し悪しを単独で決めるものではありません。</p>
      </section>
    </aside>
  )
}
