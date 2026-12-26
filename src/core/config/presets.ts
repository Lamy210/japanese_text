/**
 * Built-in Preset — 仕様書 §31
 *
 * - General Japanese    : 一般文章
 * - Technical Writing   : README・仕様書・設計書向け
 * - Strict Technical    : CI利用を想定した厳格設定
 * - Minimal             : 明確な問題だけ検出
 * - Custom              : ユーザー設定
 */

import type { RuleSetting, Severity } from '../types'
import type { AppConfig, PresetId } from './schema'

type RuleSpec = string | [ruleId: string, severity: Severity] | [ruleId: string, severity: Severity, options: Record<string, string | number | boolean>]

function spec(setting: RuleSpec): RuleSetting {
  if (typeof setting === 'string') {
    return { enabled: true, severity: 'warning' }
  }
  const [, severity, options] = setting
  return options === undefined ? { enabled: true, severity } : { enabled: true, severity, options }
}

function rules(...specs: RuleSpec[]): Record<string, RuleSetting> {
  const out: Record<string, RuleSetting> = {}
  for (const s of specs) {
    out[typeof s === 'string' ? s : s[0]] = spec(s)
  }
  return out
}

export interface PresetDefinition {
  id: PresetId
  label: string
  description: string
  rules: Record<string, RuleSetting>
  citation: AppConfig['citation']
}

export const BUILTIN_PRESETS: PresetDefinition[] = [
  {
    id: 'general',
    label: 'General Japanese',
    description: '一般日本語文章向けの標準設定。読みやすさを優先し、出典ルールは情報レベルです。',
    rules: rules(
      'typography/full-width-space',
      'typography/unnecessary-space',
      ['typography/invisible-separator', 'info'],
      'typography/punctuation',
      'typography/repeated-punctuation',
      ['typography/brackets', 'warning'],
      'typography/alnum-width',
      ['typography/katakana-long-vowel', 'info'],
      ['typography/unit-notation-consistency', 'info'],
      ['typography/version-notation-consistency', 'info'],
      ['typography/date-format-consistency', 'info'],
      ['wording/terminology', 'warning'],
      ['wording/redundancy', 'info'],
      ['wording/common-typo', 'info'],
      ['wording/ng-word', 'warning'],
      ['wording/nominalized-action', 'info'],
      ['style/honorific-consistency', 'info'],
      ['style/meeting-minutes-sections', 'info'],
      ['style/business-document-structure', 'info'],
      ['wording/request-cushion-review', 'info'],
      ['markdown/blockquote-spacing', 'info'],
      ['markdown/blockquote-blank-lines', 'info'],
      ['markdown/ordered-list-numbering', 'warning'],
      ['markdown/table-columns', 'warning'],
      ['markdown/unclosed-code-fence', 'warning'],
      ['markdown/empty-table-cell', 'info'],
      ['markdown/empty-link-text', 'warning'],
      ['markdown/unchecked-task-item', 'info'],
      ['style/list-count-mismatch', 'warning'],
      ['style/ambiguous-subject', 'info'],
      ['style/nested-clause', 'info'],
      ['style/unresolved-reference', 'info'],
      ['wording/repeated-phrase', 'info'],
      ['style/repeated-sentence-ending', 'info', { max: 3 }],
      ['wording/double-honorific', 'info'],
      ['wording/honorific-request', 'info'],
      ['wording/kudasai-hiragana', 'info'],
      ['wording/doubled-object-particle', 'info'],
      ['wording/tautology', 'info'],
      ['wording/ambiguity', 'info'],
      ['wording/double-negative', 'info'],
      ['wording/ra-nuki', 'info'],
      ['wording/sa-ire', 'info'],
      ['style/weak-specification', 'info'],
      ['style/unclear-requirement', 'info'],
      ['style/excessive-abbreviation', 'info', { max: 5 }],
      ['style/sentence-length', 'warning', { max: 100 }],
      ['style/comma-count', 'warning', { max: 4 }],
      ['style/sentence-split', 'info', { minLength: 60 }],
      ['style/particle-no-chain', 'info', { max: 3 }],
      ['style/missing-terminal-period', 'info'],
      ['style/max-kanji-continuous-length', 'info', { max: 6 }],
      ['style/non-joyo-kanji', 'info'],
      ['style/clause-comma', 'info'],
      ['style/date-weekday-mismatch', 'warning'],
      ['style/reversed-date-range', 'warning'],
      ['style/reversed-number-range', 'warning'],
      ['style/duplicate-sentence', 'info'],
      ['style/paragraph-density', 'info', { max: 5 }],
      ['style/mixed-tone', 'warning'],
      ['style/cross-paragraph-tone', 'info'],
      ['style/consecutive-conjunction', 'info'],
      ['style/additive-conjunction-density', 'info'],
      ['style/mixed-conjunction-density', 'info'],
      ['typography/nfd', 'error'],
      ['typography/hankaku-kana', 'warning'],
      ['evidence/citation-number', 'info'],
      ['evidence/citation-comparison', 'info'],
      ['evidence/citation-external-fact', 'info'],
      ['reference/undefined', 'error'],
      ['reference/empty-url', 'error'],
      ['reference/malformed-url', 'error'],
      ['reference/broken-anchor', 'warning'],
      ['reference/duplicate-id', 'warning'],
      ['reference/unused', 'info'],
      ['reference/duplicate-anchor', 'warning'],
      ['markdown/heading-order', 'warning'],
      ['markdown/duplicate-heading', 'warning'],
      ['markdown/empty-heading', 'warning']
    ),
    citation: { scope: 'paragraph', detectNumbers: true, detectComparison: true, detectExternalFact: true }
  },
  {
    id: 'technical',
    label: 'Technical Writing',
    description:
      'README・技術仕様書・設計書向け。一文は短く、出典の明記を推奨します。根拠のない性能主張は警告になります。',
    rules: rules(
      'typography/full-width-space',
      'typography/unnecessary-space',
      ['typography/invisible-separator', 'warning'],
      'typography/punctuation',
      'typography/repeated-punctuation',
      ['typography/brackets', 'warning'],
      'typography/alnum-width',
      ['typography/katakana-long-vowel', 'info'],
      ['typography/unit-notation-consistency', 'info'],
      ['typography/version-notation-consistency', 'info'],
      ['typography/date-format-consistency', 'info'],
      ['wording/terminology', 'warning'],
      ['wording/redundancy', 'warning'],
      ['wording/common-typo', 'warning'],
      ['wording/ng-word', 'warning'],
      ['wording/nominalized-action', 'info'],
      ['style/honorific-consistency', 'info'],
      ['style/meeting-minutes-sections', 'info'],
      ['style/business-document-structure', 'info'],
      ['wording/request-cushion-review', 'info'],
      ['markdown/blockquote-spacing', 'info'],
      ['markdown/blockquote-blank-lines', 'info'],
      ['markdown/ordered-list-numbering', 'warning'],
      ['markdown/table-columns', 'warning'],
      ['markdown/unclosed-code-fence', 'warning'],
      ['markdown/empty-table-cell', 'info'],
      ['markdown/empty-link-text', 'warning'],
      ['markdown/unchecked-task-item', 'info'],
      ['style/list-count-mismatch', 'warning'],
      ['style/ambiguous-subject', 'info'],
      ['style/nested-clause', 'info'],
      ['style/unresolved-reference', 'info'],
      ['wording/repeated-phrase', 'info'],
      ['style/repeated-sentence-ending', 'info', { max: 3 }],
      ['wording/double-honorific', 'info'],
      ['wording/honorific-request', 'info'],
      ['wording/kudasai-hiragana', 'info'],
      ['wording/doubled-object-particle', 'info'],
      ['wording/tautology', 'info'],
      ['wording/ambiguity', 'warning'],
      ['wording/double-negative', 'info'],
      ['wording/ra-nuki', 'info'],
      ['wording/sa-ire', 'info'],
      ['style/weak-specification', 'info'],
      ['style/unclear-requirement', 'info'],
      ['style/excessive-abbreviation', 'info', { max: 5 }],
      ['style/sentence-length', 'warning', { max: 80 }],
      ['style/comma-count', 'warning', { max: 3 }],
      ['style/sentence-split', 'info', { minLength: 50 }],
      ['style/particle-no-chain', 'info', { max: 4 }],
      ['style/missing-terminal-period', 'info'],
      ['style/max-kanji-continuous-length', 'info', { max: 8 }],
      ['style/non-joyo-kanji', 'info'],
      ['style/clause-comma', 'info'],
      ['style/date-weekday-mismatch', 'warning'],
      ['style/reversed-date-range', 'warning'],
      ['style/reversed-number-range', 'warning'],
      ['style/duplicate-sentence', 'info'],
      ['style/paragraph-density', 'info', { max: 5 }],
      ['style/mixed-tone', 'warning'],
      ['style/cross-paragraph-tone', 'info'],
      ['style/consecutive-conjunction', 'info'],
      ['style/additive-conjunction-density', 'info'],
      ['style/mixed-conjunction-density', 'info'],
      ['typography/nfd', 'error'],
      ['typography/hankaku-kana', 'error'],
      ['evidence/citation-number', 'warning'],
      ['evidence/citation-comparison', 'warning'],
      ['evidence/citation-external-fact', 'warning'],
      ['reference/undefined', 'error'],
      ['reference/empty-url', 'error'],
      ['reference/malformed-url', 'error'],
      ['reference/broken-anchor', 'warning'],
      ['reference/duplicate-id', 'warning'],
      ['reference/unused', 'info'],
      ['reference/duplicate-anchor', 'warning'],
      ['markdown/heading-order', 'warning'],
      ['markdown/duplicate-heading', 'warning'],
      ['markdown/empty-heading', 'warning']
    ),
    citation: { scope: 'paragraph', detectNumbers: true, detectComparison: true, detectExternalFact: true }
  },
  {
    id: 'strict',
    label: 'Strict Technical',
    description:
      'CI利用を想定した厳格設定。将来のCLI/CI版ではerrorがexit code非0の対象になります (§13)。',
    rules: rules(
      ['typography/full-width-space', 'error'],
      ['typography/unnecessary-space', 'error'],
      ['typography/invisible-separator', 'warning'],
      ['typography/punctuation', 'error'],
      ['typography/repeated-punctuation', 'error'],
      ['typography/brackets', 'error'],
      ['typography/alnum-width', 'error'],
      ['typography/katakana-long-vowel', 'info'],
      ['typography/unit-notation-consistency', 'info'],
      ['typography/version-notation-consistency', 'info'],
      ['typography/date-format-consistency', 'info'],
      ['wording/terminology', 'error'],
      ['wording/redundancy', 'warning'],
      ['wording/common-typo', 'warning'],
      ['wording/ng-word', 'warning'],
      ['wording/nominalized-action', 'info'],
      ['style/honorific-consistency', 'info'],
      ['style/meeting-minutes-sections', 'info'],
      ['style/business-document-structure', 'info'],
      ['wording/request-cushion-review', 'info'],
      ['markdown/blockquote-spacing', 'info'],
      ['markdown/blockquote-blank-lines', 'info'],
      ['markdown/ordered-list-numbering', 'warning'],
      ['markdown/table-columns', 'warning'],
      ['markdown/unclosed-code-fence', 'warning'],
      ['markdown/empty-table-cell', 'info'],
      ['markdown/empty-link-text', 'warning'],
      ['markdown/unchecked-task-item', 'info'],
      ['style/list-count-mismatch', 'warning'],
      ['style/ambiguous-subject', 'info'],
      ['style/nested-clause', 'info'],
      ['style/unresolved-reference', 'info'],
      ['wording/repeated-phrase', 'warning'],
      ['style/repeated-sentence-ending', 'info', { max: 3 }],
      ['wording/double-honorific', 'warning'],
      ['wording/honorific-request', 'warning'],
      ['wording/kudasai-hiragana', 'info'],
      ['wording/doubled-object-particle', 'warning'],
      ['wording/tautology', 'info'],
      ['wording/ambiguity', 'warning'],
      ['wording/double-negative', 'info'],
      ['wording/ra-nuki', 'info'],
      ['wording/sa-ire', 'info'],
      ['style/weak-specification', 'info'],
      ['style/unclear-requirement', 'info'],
      ['style/excessive-abbreviation', 'info', { max: 4 }],
      ['style/sentence-length', 'error', { max: 60 }],
      ['style/comma-count', 'warning', { max: 3 }],
      ['style/sentence-split', 'info', { minLength: 40 }],
      ['style/particle-no-chain', 'info', { max: 2 }],
      ['style/missing-terminal-period', 'info'],
      ['style/max-kanji-continuous-length', 'info', { max: 5 }],
      ['style/non-joyo-kanji', 'info'],
      ['style/clause-comma', 'info'],
      ['style/date-weekday-mismatch', 'warning'],
      ['style/reversed-date-range', 'warning'],
      ['style/reversed-number-range', 'warning'],
      ['style/duplicate-sentence', 'info'],
      ['style/paragraph-density', 'info', { max: 5 }],
      ['style/mixed-tone', 'error'],
      ['style/cross-paragraph-tone', 'warning'],
      ['style/consecutive-conjunction', 'warning'],
      ['style/additive-conjunction-density', 'info'],
      ['style/mixed-conjunction-density', 'info'],
      ['typography/nfd', 'error'],
      ['typography/hankaku-kana', 'error'],
      ['evidence/citation-number', 'warning'],
      ['evidence/citation-comparison', 'warning'],
      ['evidence/citation-external-fact', 'warning'],
      ['reference/undefined', 'error'],
      ['reference/empty-url', 'error'],
      ['reference/malformed-url', 'error'],
      ['reference/broken-anchor', 'error'],
      ['reference/duplicate-id', 'error'],
      ['reference/unused', 'warning'],
      ['reference/duplicate-anchor', 'error'],
      ['markdown/heading-order', 'error'],
      ['markdown/duplicate-heading', 'warning'],
      ['markdown/empty-heading', 'warning']
    ),
    citation: { scope: 'paragraph', detectNumbers: true, detectComparison: true, detectExternalFact: true }
  },
  {
    id: 'minimal',
    label: 'Minimal',
    description: '明確な問題 (壊れた参照・表記の誤り・空白) だけを検出します。ヒューリスティック系ルールは無効です。',
    rules: rules(
      'typography/full-width-space',
      'typography/unnecessary-space',
      'typography/punctuation',
      'typography/repeated-punctuation',
      'typography/alnum-width',
      ['wording/terminology', 'warning'],
      ['wording/common-typo', 'warning'],
      ['typography/nfd', 'error'],
      ['typography/hankaku-kana', 'warning'],
      ['reference/undefined', 'error'],
      ['reference/empty-url', 'error'],
      ['reference/malformed-url', 'error'],
      ['reference/broken-anchor', 'warning'],
      ['reference/duplicate-id', 'warning'],
      ['markdown/heading-order', 'warning']
    ),
    citation: { scope: 'paragraph', detectNumbers: false, detectComparison: false, detectExternalFact: false }
  }
]

export function getPreset(id: PresetId): PresetDefinition | undefined {
  return BUILTIN_PRESETS.find((p) => p.id === id)
}

export const PRESET_LABELS: Record<PresetId, string> = {
  general: 'General Japanese',
  technical: 'Technical Writing',
  strict: 'Strict Technical',
  minimal: 'Minimal',
  custom: 'Custom'
}
