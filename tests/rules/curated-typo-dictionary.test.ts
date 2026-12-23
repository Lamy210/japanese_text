import { describe, expect, test } from 'vitest'
import {
  CURATED_TYPO_DICTIONARY_VERSION,
  findCuratedTypo,
  listCuratedTypos
} from '../../src/core/dictionary/curated-typos'
import { createAllowedTypoTerm } from '../../src/core/rules/fast/common-typo'
import { formatDocument } from '../../src/core/formatter/formatter'
import { runSingleRule, testConfig } from '../helpers'

const LEGACY_PAIRS: readonly (readonly [string, string])[] = [
  ['シュミレーション', 'シミュレーション'],
  ['コミニュケーション', 'コミュニケーション'],
  ['デバック', 'デバッグ'],
  ['うる覚え', 'うろ覚え'],
  ['コミニュティ', 'コミュニティ'],
  ['アクセサビリティ', 'アクセシビリティ'],
  ['シュミレーター', 'シミュレーター'],
  ['シュミレータ', 'シミュレータ']
]

const NEW_PAIRS: readonly (readonly [string, string])[] = [
  ['メンテナス', 'メンテナンス'],
  ['パフォマンス', 'パフォーマンス'],
  ['キーワド', 'キーワード'],
  ['コミュニケション', 'コミュニケーション'],
  ['セション', 'セッション']
]

describe('Phase 6A curated typo dictionary contract', () => {
  test('preserves all eight original pairs and their diagnostic traversal order', () => {
    expect(CURATED_TYPO_DICTIONARY_VERSION).toBe(2)
    const entries = listCuratedTypos()
    // 既存8組は先頭にそのまま残す（回帰契約）。追加分はその後ろに並ぶ。
    expect(entries.slice(0, LEGACY_PAIRS.length).map(entry => [entry.wrong, entry.preferred])).toEqual(LEGACY_PAIRS)
    expect(entries).toHaveLength(LEGACY_PAIRS.length + NEW_PAIRS.length)
    expect(new Set(entries.map(entry => entry.wrong)).size).toBe(entries.length)
  })

  test('exposes immutable entries and stable indexed exact lookups', () => {
    const entries = listCuratedTypos()
    expect(listCuratedTypos()).toBe(entries)
    expect(Object.isFrozen(entries)).toBe(true)
    for (const entry of entries) {
      expect(Object.isFrozen(entry)).toBe(true)
      expect(findCuratedTypo(entry.wrong)).toBe(entry)
      expect(findCuratedTypo(entry.preferred)).toBeUndefined()
    }
    expect(findCuratedTypo('デバッグです')).toBeUndefined()
    expect(findCuratedTypo('')).toBeUndefined()
  })

  test.each(LEGACY_PAIRS)('keeps detection and allowance in sync for %s', (wrong, preferred) => {
    const text = `📚${wrong}を確認します。`
    const config = testConfig()
    const findings = runSingleRule('wording/common-typo', text, config)
    expect(findings).toHaveLength(1)
    const diagnostic = findings[0]!
    expect(text.slice(diagnostic.start, diagnostic.end)).toBe(wrong)
    expect(diagnostic.replacement).toBe(preferred)
    expect(diagnostic.fixKind).toBe('suggestion')
    expect(formatDocument(text, findings).text).toBe(text)

    const allowed = createAllowedTypoTerm(diagnostic, text, config.terminology, 'allow-phase6a')!
    expect(allowed).toMatchObject({ preferred: wrong, rejected: [] })
    config.terminology.push(allowed)
    expect(runSingleRule('wording/common-typo', text, config)).toEqual([])
  })

  test.each(NEW_PAIRS)('detects %s with reviewed positive and negative cases', (wrong, preferred) => {
    const config = testConfig()
    // 陽性: 誤表記は1件だけ検出される
    const positive = `📚${wrong}を確認します。`
    const findings = runSingleRule('wording/common-typo', positive, config)
    expect(findings).toHaveLength(1)
    const diagnostic = findings[0]!
    expect(positive.slice(diagnostic.start, diagnostic.end)).toBe(wrong)
    expect(diagnostic.replacement).toBe(preferred)
    expect(diagnostic.fixKind).toBe('suggestion')

    // 陰性: 正しい表記は検出しない
    expect(runSingleRule('wording/common-typo', `📚${preferred}を確認します。`, config)).toEqual([])
    // 陰性: カタカナが隣接する固有名詞風の綴りは保護される
    expect(runSingleRule('wording/common-typo', `📚${wrong}ターボを確認します。`, config)).toEqual([])
  })

  test('never accepts a spoofed replacement as a new allowance', () => {
    const text = '📚コミニュティを確認します。'
    const diagnostic = runSingleRule('wording/common-typo', text, testConfig())[0]!
    expect(createAllowedTypoTerm({ ...diagnostic, replacement: '別の表記' }, text, [], 'test')).toBeNull()
  })
})
