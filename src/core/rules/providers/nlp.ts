import type { CoreRule } from '../../types'
import type { RuleManifest, RuleProvider } from './types'
import { SIMPLE_PPDB_RULE_ID } from '../../nlp/simple-ppdb-provider'
import { ENUMERATION_RULE_ID } from '../../nlp/enumeration-provider'
import { PARTICLE_REPETITION_RULE_ID } from '../../nlp/particle-repetition-provider'
import { NOUN_CHAIN_RULE_ID } from '../../nlp/noun-chain-provider'

export const NLP_RULE_IDS = [
  SIMPLE_PPDB_RULE_ID,
  ENUMERATION_RULE_ID,
  PARTICLE_REPETITION_RULE_ID,
  NOUN_CHAIN_RULE_ID
] as const

/** NLP Provider metadata. NLP rules are executed asynchronously by the NLP worker, not as synchronous CoreRules. */
export const NLP_RULE_META: Record<
  string,
  { description: string; defaultSeverity: 'info' | 'warning' | 'error'; optionDefs?: CoreRule['optionDefs'] }
> = {
  [SIMPLE_PPDB_RULE_ID]: {
    description:
      '簡単な言い換え候補を提示します (Simple PPDB)。意味が変わらないことを確認してから適用してください。',
    defaultSeverity: 'info'
  },
  [ENUMERATION_RULE_ID]: {
    description:
      '名詞句の列挙を箇条書きに書き換える候補を提示します。意味が変わらないことを確認してから適用してください。',
    defaultSeverity: 'info'
  },
  [PARTICLE_REPETITION_RULE_ID]: {
    description:
      '同じ助詞が連続している箇所を検出します。不要な助詞や入力の重複がないか確認してください。',
    defaultSeverity: 'info'
  },
  [NOUN_CHAIN_RULE_ID]: {
    description:
      '名詞が3語以上連続している箇所を検出します。助詞「の」などを入れるか、文を分けると読みやすくなります。',
    defaultSeverity: 'info'
  }
}

const metadata: RuleManifest[] = NLP_RULE_IDS.map((id) => {
  const rule = NLP_RULE_META[id]!
  const category = id.startsWith('style/') ? 'style' : 'wording'
  return {
    id,
    providerId: 'nlp',
    source: 'nlp',
    category,
    tier: 'idle',
    description: rule.description,
    defaultSeverity: rule.defaultSeverity,
    ...(rule.optionDefs === undefined ? {} : { optionDefs: structuredClone(rule.optionDefs) })
  }
})

/** NLP rules are executed by the NLP worker/controller, not as synchronous CoreRules. */
export const nlpRuleProvider: RuleProvider = {
  id: 'nlp',
  listManifests: () => metadata.map((item) => structuredClone(item)),
  createRules: () => []
}
