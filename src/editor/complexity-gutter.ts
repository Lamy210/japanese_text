/**
 * 文の複雑性ヒートマップ — Gutter背景色で視覚化。
 * 校正診断ではなく、文章リファクタリングの参考指標。
 */
import { EditorView, gutter, GutterMarker } from '@codemirror/view'
import { StateField, StateEffect, type Extension } from '@codemirror/state'
import { scoreSentenceComplexity, type ComplexityLevel } from '../core/metrics/sentence-complexity'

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
  constructor(private readonly level: ComplexityLevel) {
    super()
  }

  toDOM(): Text {
    // Gutter内には空テキスト。背景色はCSSで制御
    return document.createTextNode('')
  }

  eq(other: ComplexityMarker): boolean {
    return other instanceof ComplexityMarker && other.level === this.level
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
        return new ComplexityMarker(info.level)
      },
      initialSpacer: () => new ComplexityMarker('simple')
    })
  ]
}

/** エディタビューの複雑性スコアを更新する */
export function updateComplexity(view: EditorView): void {
  const text = view.state.doc.toString()
  const scores = scoreSentenceComplexity(text)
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
