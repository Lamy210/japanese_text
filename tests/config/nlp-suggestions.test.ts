import { describe, expect, test } from 'vitest'
import { createDefaultConfig, validateAppConfig } from '../../src/core/config/validate'
import { prepareConfigImport } from '../../src/core/config/transfer'

describe('nlpSuggestions 設定', () => {
  test('既定は言い換え・箇条書き化ともに有効', () => {
    expect(createDefaultConfig().nlpSuggestions).toEqual({
      paraphrase: true,
      bulletize: true,
      particleRepeat: true,
      nounChain: true
    })
  })

  test('部分指定はもう一方の既定値を保持する', () => {
    const config = validateAppConfig({ nlpSuggestions: { paraphrase: false } })
    expect(config.nlpSuggestions).toEqual({
      paraphrase: false,
      bulletize: true,
      particleRepeat: true,
      nounChain: true
    })
  })

  test('オブジェクト以外は拒否する', () => {
    expect(() => validateAppConfig({ nlpSuggestions: true })).toThrow()
    expect(() => validateAppConfig({ nlpSuggestions: ['paraphrase'] })).toThrow()
  })

  test('設定のImportで往復できる', () => {
    const imported = prepareConfigImport(
      { nlpSuggestions: { bulletize: false } },
      createDefaultConfig()
    )
    expect(imported.nlpSuggestions).toEqual({
      paraphrase: true,
      bulletize: false,
      particleRepeat: true,
      nounChain: true
    })
  })
})
