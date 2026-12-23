import { beforeEach, describe, expect, test } from 'vitest'
import { appState } from '../../src/state/app-state'
import { createDefaultConfig } from '../../src/core/config/validate'
import { getPreset } from '../../src/core/config/presets'

describe('preset switching keeps unapplied rules unapplied', () => {
  beforeEach(() => {
    appState.loadConfigFrom(createDefaultConfig())
  })

  test('switching to minimal drops the rules it does not include', () => {
    appState.applyPreset('minimal')
    expect(appState.config.preset).toBe('minimal')
    expect(appState.config.rules['style/sentence-split']).toBeUndefined()
    expect(appState.config.rules['typography/full-width-space']).toBeDefined()
  })

  test('loading a saved config keeps rules outside the profile unapplied', () => {
    const minimal = createDefaultConfig()
    minimal.rules = structuredClone(getPreset('minimal')?.rules ?? {})
    minimal.preset = 'minimal'
    const result = appState.loadConfigFrom(minimal, { mergePresetRules: false })
    expect(result.ok).toBe(true)
    expect(appState.config.rules['style/sentence-split']).toBeUndefined()
  })

  test('imports still merge the General preset defaults', () => {
    const result = appState.loadConfigFrom({
      schemaVersion: 2,
      preset: 'custom',
      rules: { 'typography/full-width-space': { enabled: false, severity: 'warning' } }
    })
    expect(result.ok).toBe(true)
    expect(appState.config.rules['typography/full-width-space']?.enabled).toBe(false)
    expect(appState.config.rules['style/sentence-split']).toBeDefined()
  })
})
