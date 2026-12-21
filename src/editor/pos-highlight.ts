/**
 * 品詞別シンタックスハイライト — MorphToken.pos に基づくテキスト装飾。
 * 校正診断ではなく、文章構造の可視化支援。
 */
import { EditorView, Decoration, type DecorationSet } from '@codemirror/view'
import { StateField, StateEffect, RangeSetBuilder } from '@codemirror/state'
import type { MorphToken } from '../core/nlp/types'

/** 品詞 → CSSクラスのマッピング */
const POS_CLASSES: Record<string, string> = {
  'noun': 'cm-pos-noun',
  'verb': 'cm-pos-verb',
  'adjective': 'cm-pos-adjective',
  'particle': 'cm-pos-particle',
  'auxiliary': 'cm-pos-auxiliary',
  'adverb': 'cm-pos-adverb',
  'conjunction': 'cm-pos-conjunction',
  'symbol': 'cm-pos-symbol',
  'other': 'cm-pos-other'
}

/** 外部からデコレーションを設定するためのStateEffect */
export const setPosTokensEffect = StateEffect.define<MorphToken[]>()

/** デコレーションをクリアするためのStateEffect */
export const clearPosTokensEffect = StateEffect.define<void>()

/** MorphToken配列 → DecorationSet への変換 */
function buildDecorations(tokens: readonly MorphToken[], docLength: number): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  // startUtf16順にソート（重複・ネストなしを前提）
  const sorted = [...tokens].sort((a, b) => a.startUtf16 - b.startUtf16)
  for (const token of sorted) {
    // ドキュメント範囲外のトークンはスキップ
    if (token.startUtf16 < 0 || token.endUtf16 > docLength || token.startUtf16 >= token.endUtf16) {
      continue
    }
    const className = POS_CLASSES[token.pos] ?? 'cm-pos-other'
    const deco = Decoration.mark({ class: className })
    builder.add(token.startUtf16, token.endUtf16, deco)
  }
  return builder.finish()
}

/** 品詞ハイライト用StateField */
const posHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, tr) {
    // ドキュメント変更時はクリア（オフセットが無効になるため）
    if (tr.docChanged) return Decoration.none
    for (const effect of tr.effects) {
      if (effect.is(setPosTokensEffect)) {
        return buildDecorations(effect.value, tr.state.doc.length)
      }
      if (effect.is(clearPosTokensEffect)) {
        return Decoration.none
      }
    }
    return decorations
  },
  provide: (field) => EditorView.decorations.from(field)
})

/** 品詞ハイライト拡張 */
export function posHighlight(): readonly any[] {
  return [posHighlightField]
}

/** エディタビューにMorphToken配列を反映する */
export function applyPosTokens(view: EditorView, tokens: readonly MorphToken[]): void {
  view.dispatch({ effects: setPosTokensEffect.of([...tokens]) })
}

/** エディタビューの品詞ハイライトをクリアする */
export function clearPosTokens(view: EditorView): void {
  view.dispatch({ effects: clearPosTokensEffect.of(undefined) })
}
