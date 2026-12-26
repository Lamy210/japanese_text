import { describe, expect, test } from 'vitest'
import {
  getProseSmellForRule,
  IMPLEMENTED_SMELLS,
  PROSE_SMELL_META
} from '../../src/core/rules/smell-mapping'
import { SIMPLE_PPDB_RULE_ID } from '../../src/core/nlp/simple-ppdb-provider'
import { ENUMERATION_RULE_ID } from '../../src/core/nlp/enumeration-provider'
import { PARTICLE_REPETITION_RULE_ID } from '../../src/core/nlp/particle-repetition-provider'
import { countProseSmells } from '../../src/core/metrics/prose-smells'

describe('NLP診断のスメル統合', () => {
  test('言い換え・箇条書き化・助詞重複もスメルに分類される', () => {
    expect(getProseSmellForRule(SIMPLE_PPDB_RULE_ID)).toBe('paraphrase-candidate')
    expect(getProseSmellForRule(ENUMERATION_RULE_ID)).toBe('list-candidate')
    expect(getProseSmellForRule(PARTICLE_REPETITION_RULE_ID)).toBe('duplicated-statement')
  })

  test('追加したスメルは実装済み一覧と表示メタを持つ', () => {
    expect(IMPLEMENTED_SMELLS).toContain('paraphrase-candidate')
    expect(IMPLEMENTED_SMELLS).toContain('list-candidate')
    for (const smell of IMPLEMENTED_SMELLS) {
      expect(PROSE_SMELL_META[smell].label.length).toBeGreaterThan(0)
    }
  })

  test('countProseSmells は NLP 診断を同じ集計に含める', () => {
    expect(
      countProseSmells([SIMPLE_PPDB_RULE_ID, ENUMERATION_RULE_ID, PARTICLE_REPETITION_RULE_ID])
    ).toEqual([
      { smell: 'duplicated-statement', count: 1 },
      { smell: 'list-candidate', count: 1 },
      { smell: 'paraphrase-candidate', count: 1 }
    ])
  })

  test('名詞の連鎖と文の重複も対応するスメルに含まれる', () => {
    expect(getProseSmellForRule('style/noun-chain-morph')).toBe('noun-chain')
    expect(getProseSmellForRule('style/max-kanji-continuous-length')).toBe('noun-chain')
    expect(getProseSmellForRule('style/duplicate-sentence')).toBe('duplicated-statement')
    expect(getProseSmellForRule('wording/repeated-phrase')).toBe('duplicated-statement')
    expect(IMPLEMENTED_SMELLS).toContain('noun-chain')
  })
})
