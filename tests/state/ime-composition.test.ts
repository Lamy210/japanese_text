import { afterEach, describe, expect, test } from 'vitest'
import { appState } from '../../src/state/app-state'

describe('IME変換中の解析抑制', () => {
  afterEach(() => {
    appState.setImeComposing(false)
  })

  test('imeComposing は初期状態で false', () => {
    expect(appState.imeComposing()).toBe(false)
  })

  test('setImeComposing で状態を切り替えられる', () => {
    appState.setImeComposing(true)
    expect(appState.imeComposing()).toBe(true)
    appState.setImeComposing(false)
    expect(appState.imeComposing()).toBe(false)
  })

  test('変換中に文書が更新されても revision は進む', () => {
    appState.setImeComposing(true)
    const before = appState.revision()
    appState.onDocumentEdited('変換途中の文字列')
    expect(appState.revision()).toBe(before + 1)
    expect(appState.documentText()).toBe('変換途中の文字列')
  })
})
