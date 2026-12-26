/**
 * 文の複雑性ヒートマップ — Gutter背景色で視覚化。
 * 校正診断ではなく、文章リファクタリングの参考指標。
 */
import { EditorView, gutter, GutterMarker } from '@codemirror/view'
import { StateField, StateEffect, type Extension } from '@codemirror/state'
import { scoreSentenceComplexity, type ComplexityLevel, type SentenceComplexity } from '../core/metrics/sentence-complexity'

// 行ごとの複雑性情報
interface LineComplexity {
  readonly level: ComplexityLevel
  readonly score: number
}

// StateEffect: スコア更新通知
const updateComplexityEffect = StateEffect.define<Map<number, LineComplexity>>()

// StateField: 行番号→複雑性のマッピングを保持
const complexityField = StateField.define<Map<number, LineComplexity>>({
  create: () => new Map(),
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(updateComplexityEffect)) {
        return effect.value
      }
    }
    // ドキュメント変更時は古いデータをクリア（再計算まで非表示）
    if (tr.docChanged) return new Map()
    return value
  }
})

// カスタムGutterMarker
class ComplexityMarker extends GutterMarker {
  readonly elementClass: string

  constructor(
    private readonly level: ComplexityLevel,
    private readonly score: number
  ) {
    super()
    this.elementClass = `cm-complexity-${level}`
  }

  toDOM(): Node {
    // Gutter内は背景色で示し、読み上げ用のラベルを併設する（色だけに依存しない）
    const span = document.createElement('span')
    span.className = 'cm-complexity-marker'
    span.setAttribute('aria-label', `複雑度 ${this.level} (${this.score.toFixed(1)})`)
    span.title = `複雑度: ${this.level} (${this.score.toFixed(1)})`
    return span
  }

  eq(other: GutterMarker): boolean {
    return (
      other instanceof ComplexityMarker &&
      other.level === this.level &&
      other.score === this.score
    )
  }
}

/** 複雑性Gutter拡張 */
export function complexityGutter(): Extension {
  return [
    complexityField,
    gutter({
      class: 'cm-complexity-gutter',
      lineMarker(view, line) {
        const map = view.state.field(complexityField)
        const info = map.get(line.from)
        if (info === undefined) return null
        return new ComplexityMarker(info.level, info.score)
      },
      initialSpacer: () => new ComplexityMarker('simple', 0)
    })
  ]
}

/**
 * エディタビューの複雑性スコアを更新する。
 * 共有ストア（src/state/complexity-analysis.ts）から得た結果を反映する場合は
 * applyComplexityScores を直接使う。
 */
export function updateComplexity(view: EditorView): void {
  applyComplexityScores(view, scoreSentenceComplexity(view.state.doc.toString()))
}

/** 計算済みの複雑性スコアをガターへ反映する */
export function applyComplexityScores(
  view: EditorView,
  scores: readonly SentenceComplexity[]
): void {
  const map = new Map<number, LineComplexity>()

  for (const s of scores) {
    // 文の開始位置に対応する行を取得
    const line = view.state.doc.lineAt(s.start)
    // 同じ行に複数の文がある場合、最も高いスコアを採用
    const existing = map.get(line.from)
    if (existing === undefined || s.score > existing.score) {
      map.set(line.from, { level: s.level, score: s.score })
    }
  }

  view.dispatch({ effects: updateComplexityEffect.of(map) })
}
