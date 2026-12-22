/**
 * EditorPane — CodeMirror 6 マウント + 診断の反映 (§9.1 Main Editor)
 */

import { onMount, onCleanup, createEffect, Show } from 'solid-js'
import { EditorView, lineNumbers } from '@codemirror/view'
import { Transaction } from '@codemirror/state'
import { setDiagnostics } from '@codemirror/lint'
import { createEditorExtensions, toCodeMirrorDiagnostics, lineNumbersCompartment } from '../editor/cm-extensions'
import { setEditorView } from '../editor/editor-adapter'
import { appState } from '../state/app-state'
import { lintController } from '../state/lint-controller'
import { formatDocumentAction, persistDocumentDebounced } from '../state/actions'
import { complexityGutter, updateComplexity } from '../editor/complexity-gutter'
import { posHighlight, applyPosTokens, clearPosTokens } from '../editor/pos-highlight'
import '../styles/complexity-gutter.css'
import '../styles/pos-highlight.css'

export function EditorPane() {
  let container: HTMLDivElement | undefined

  onMount(() => {
    if (container === undefined) return
    const view = new EditorView({
      doc: appState.documentText(),
      parent: container,
      extensions: [
        ...createEditorExtensions({
          onDocumentChanged: (update) => {
            if (!update.docChanged) return
            const text = update.state.doc.toString()
            appState.onDocumentEdited(text)
            lintController.scheduleLint()

            const workspaceId = appState.activeWorkspaceId()
            const documentId = appState.activeDocumentId()
            if (workspaceId !== undefined && documentId !== undefined) {
              const summary = appState.documentSummaries().find((value) => value.id === documentId)
              if (summary !== undefined && summary.workspaceId === workspaceId) {
                persistDocumentDebounced({
                  workspaceId,
                  documentId,
                  name: appState.documentName(),
                  content: text,
                  docType: appState.docType(),
                  sourceKind: summary.sourceKind,
                  createdAt: summary.createdAt,
                  updatedAt: Date.now()
                })
              }
            }
          },
          onFormatShortcut: () => {
            void formatDocumentAction()
          },
          showLineNumbers: appState.config.editor.showLineNumbers
        }),
        complexityGutter(),
        posHighlight()
      ]
    })
    setEditorView(view)

    createEffect(() => {
      const diagnostics = appState.diagnostics()
      // 本文が短くなった直後に古い範囲の診断が残ることがある。
      // 範囲外の診断が1件でもあると setDiagnostics 全体が失敗するため、
      // 現在の文書に適用できるものだけを渡す。
      const docLength = view.state.doc.length
      const applicable = diagnostics.filter(
        (d) => d.start >= 0 && d.start <= d.end && d.end <= docLength
      )
      view.dispatch(setDiagnostics(view.state, toCodeMirrorDiagnostics(applicable)))
    })

    createEffect(() => {
      const text = appState.documentText()
      if (view.state.doc.toString() === text) return
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: [Transaction.addToHistory.of(false)]
      })
    })

    createEffect(() => {
      const show = appState.config.editor.showLineNumbers
      view.dispatch({
        effects: lineNumbersCompartment.reconfigure(show ? lineNumbers() : [])
      })
    })

    // 複雑性ヒートマップ: デバウンス付き更新 (300ms)
    let complexityTimer: ReturnType<typeof setTimeout> | null = null
    createEffect(() => {
      // documentText() の変更を監視（リアクティブ依存）
      appState.documentText()
      if (complexityTimer !== null) clearTimeout(complexityTimer)
      complexityTimer = setTimeout(() => {
        updateComplexity(view)
      }, 300)
    })

    // 品詞ハイライト: NLP Worker結果のmorphTokens変更時にデコレーションを更新
    createEffect(() => {
      const tokens = appState.morphTokens()
      if (tokens.length > 0) {
        applyPosTokens(view, tokens)
      } else {
        clearPosTokens(view)
      }
    })

    onCleanup(() => {
      if (complexityTimer !== null) clearTimeout(complexityTimer)
      view.destroy()
      setEditorView(null)
    })
  })

  return (
    <section class="editor-pane" aria-label="文書エディタ">
      <div class="editor-container" ref={container} role="textbox" aria-multiline="true" aria-label="文書編集領域" />
      <Show when={appState.workerStatus() === 'error'}>
        <div class="editor-worker-error" role="alert">
          解析Workerが停止しています。Editorは引き続き利用できます。
          <button type="button" class="btn btn-small" onClick={() => lintController.restartWorker()}>
            Workerを再生成
          </button>
        </div>
      </Show>
    </section>
  )
}
