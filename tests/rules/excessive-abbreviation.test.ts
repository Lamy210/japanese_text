import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { getProseSmellForRule, IMPLEMENTED_SMELLS } from '../../src/core/rules/smell-mapping'

const id = 'style/excessive-abbreviation'
const dense = 'API、JSON、HTTP、URL、ID、CSV を確認する。'

describe('style/excessive-abbreviation: 略語の多用', () => {
  test('未定義の略語が上限を超える段落を検出する', () => {
    const diagnostics = runSingleRule(id, dense, testConfig())
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    // 上限 (5) を超えた6種類目「CSV」を指す
    expect(dense.slice(d.start, d.end)).toBe('CSV')
    expect(d.message).toContain('6種類')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('上限ちょうどでは検出しない', () => {
    expect(runSingleRule(id, 'API、JSON、HTTP、URL、ID を確認する。', testConfig())).toEqual([])
  })

  test('max オプションで上限を変更できる', () => {
    const config = testConfig()
    config.rules[id] = { enabled: true, severity: 'info', options: { max: 2 } }
    const diagnostics = runSingleRule(id, 'API、JSON、HTTP を確認する。', config)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]?.message).toContain('3種類')
  })

  test('定義済みの略語は数えない (直後の括弧・括弧内・コロン)', () => {
    expect(runSingleRule(id, 'NLP（自然言語処理）、API、JSON、HTTP、URL、ID', testConfig())).toEqual([])
    expect(runSingleRule(id, '（API）、JSON、HTTP、URL、ID、CSV', testConfig())).toEqual([])
    expect(runSingleRule(id, 'API: Application Programming Interface、JSON、HTTP、URL、ID', testConfig())).toEqual([])
    expect(runSingleRule(id, 'API とは何か、JSON、HTTP、URL、ID', testConfig())).toEqual([])
  })

  test('用語集に登録された略語は数えない', () => {
    const config = testConfig({ terminology: [{ id: 't1', preferred: 'API', rejected: [] }] })
    expect(runSingleRule(id, 'API、JSON、HTTP、URL、ID、CSV', config)).toEqual([])
  })

  test('ローマ数字は略語として数えない', () => {
    expect(runSingleRule(id, 'API、JSON、HTTP、URL、ID、II、III、IV', testConfig())).toEqual([])
  })

  test('小文字の単語やコード内の略語は数えない', () => {
    expect(runSingleRule(id, 'api json http url id csv', testConfig())).toEqual([])
    expect(runSingleRule(id, '`API JSON HTTP URL ID CSV` を確認する。', testConfig())).toEqual([])
  })

  test('見出し・リスト・表の行は対象外', () => {
    expect(runSingleRule(id, '# API JSON HTTP URL ID CSV', testConfig())).toEqual([])
    expect(runSingleRule(id, '- API JSON HTTP URL ID CSV', testConfig())).toEqual([])
    expect(runSingleRule(id, '| API | JSON | HTTP | URL | ID | CSV |', testConfig())).toEqual([])
  })

  test('段落ごとに独立して数える', () => {
    const text = `${dense}\n\nJSON、HTTP、URL、ID、CSV、XML を見る。`
    expect(runSingleRule(id, text, testConfig())).toHaveLength(2)
    // 1段落にまとめると種類が増えるが、上限を超える診断は段落あたり1件
    expect(runSingleRule(id, `${dense} JSON、HTTP、URL、ID、CSV、XML を見る。`, testConfig())).toHaveLength(1)
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = `🚀${dense}`
    const diagnostics = runSingleRule(id, text, testConfig())
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('CSV')
  })

  test('同じ入力に対して決定的な結果を返す', () => {
    expect(runSingleRule(id, dense, testConfig())).toEqual(runSingleRule(id, dense, testConfig()))
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]?.enabled).toBe(true)
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })

  test('Prose Smell「略語多用」にマップされる', () => {
    expect(getProseSmellForRule(id)).toBe('excessive-abbreviation')
    expect(IMPLEMENTED_SMELLS).toContain('excessive-abbreviation')
  })
})
