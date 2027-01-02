import type { AppConfig } from '../../config/schema'
import type { CoreRule } from '../../types'
import type { RuleManifest, RuleProvider } from './types'

import { fullWidthSpaceRule, unnecessarySpaceRule } from '../fast/whitespace'
import { invisibleSeparatorRule } from '../fast/invisible-separator'
import { punctuationRule } from '../fast/punctuation'
import { repeatedPunctuationRule } from '../fast/repeated-punctuation'
import { bracketsRule } from '../fast/brackets'
import { alnumWidthRule } from '../fast/alnum-width'
import { katakanaLongVowelRule } from '../fast/katakana-long-vowel'
import { unitNotationConsistencyRule } from '../fast/unit-notation-consistency'
import { versionNotationConsistencyRule } from '../fast/version-notation-consistency'
import { dateFormatConsistencyRule } from '../fast/date-format-consistency'
import { createNgWordRule } from '../fast/ng-word'
import { createTerminologyRule } from '../fast/terminology'
import { redundancyRule } from '../fast/redundancy'
import { createCommonTypoRule } from '../fast/common-typo'
import { nominalizedActionRule } from '../fast/nominalized-action'
import { honorificConsistencyRule } from '../fast/honorific-consistency'
import { meetingMinutesSectionsRule } from '../fast/meeting-minutes'
import { businessDocumentStructureRule } from '../fast/business-document-structure'
import { blockquoteSpacingRule, unnecessaryCushionRule } from '../fast/business-writing'
import { blockquoteBlankLinesRule } from '../fast/blockquote-blank-lines'
import { repeatedPhraseRule, consecutiveConjunctionRule, additiveConjunctionDensityRule, mixedConjunctionDensityRule } from '../fast/repeated-expression'
import { repeatedSentenceEndingRule } from '../fast/repeated-ending'
import { doubleHonorificRule } from '../fast/double-honorific'
import { honorificRequestRule } from '../fast/honorific-request'
import { kudasaiHiraganaRule } from '../fast/kudasai-hiragana'
import { doubledObjectParticleRule } from '../fast/doubled-object-particle'
import { tautologyRule } from '../fast/tautology'
import { ambiguityRule } from '../fast/ambiguity'
import { doubleNegativeRule } from '../fast/double-negative'
import { raNukiRule } from '../fast/ra-nuki'
import { saIreRule } from '../fast/sa-ire'
import { weakSpecificationRule } from '../fast/weak-specification'
import { unclearRequirementRule } from '../fast/unclear-requirement'
import { vagueQuantityRule } from '../fast/vague-quantity'
import { createExcessiveAbbreviationRule } from '../fast/excessive-abbreviation'
import { commaCountRule } from '../deep/comma-count'
import { sentenceSplitRule } from '../fast/sentence-split'
import { particleNoChainRule } from '../fast/particle-no-chain'
import { missingTerminalPeriodRule } from '../fast/missing-terminal-period'
import { maxKanjiContinuousLengthRule } from '../fast/max-kanji-continuous-length'
import { clauseCommaRule } from '../fast/clause-comma'
import { dateWeekdayRule } from '../fast/date-weekday'
import { reversedDateRangeRule } from '../fast/reversed-date-range'
import { duplicateSentenceRule } from '../fast/duplicate-sentence'
import { reversedNumberRangeRule } from '../fast/reversed-number-range'
import { ambiguousRangeBoundaryRule } from '../fast/ambiguous-range-boundary'
import { overgeneralizationRule } from '../fast/overgeneralization'
import { repeatedModifierRule } from '../fast/repeated-modifier'
import { excessiveModificationRule } from '../fast/excessive-modification'
import { orderedListNumberingRule } from '../markdown/ordered-list-numbering'
import { tableColumnsRule } from '../markdown/table-columns'
import { unclosedCodeFenceRule } from '../markdown/unclosed-code-fence'
import { emptyTableCellRule } from '../markdown/empty-table-cell'
import { emptyLinkTextRule } from '../markdown/empty-link-text'
import { genericLinkTextRule } from '../markdown/generic-link-text'
import { uncheckedTaskItemRule } from '../markdown/unchecked-task-item'
import { listCountMismatchRule } from '../fast/list-count-mismatch'
import { ambiguousSubjectRule } from '../fast/ambiguous-subject'
import { nestedClauseRule } from '../fast/nested-clause'
import { unresolvedReferenceRule } from '../fast/unresolved-reference'
import { nonJoyoKanjiRule } from '../fast/non-joyo-kanji'
import { paragraphDensityRule } from '../fast/paragraph-density'
import { paragraphSplitRule } from '../fast/paragraph-split'
import { mixedToneRule } from '../fast/mixed-tone'
import { crossParagraphToneRule } from '../fast/cross-paragraph-tone'
import { headingOrderRule } from '../markdown/heading-order'
import { duplicateHeadingRule } from '../markdown/duplicate-heading'
import { emptyHeadingRule } from '../markdown/empty-heading'
import { emphasisDensityRule } from '../markdown/emphasis-density'
import { longHeadingRule } from '../markdown/long-heading'
import {
  createCitationNumberRule,
  createCitationComparisonRule,
  createCitationExternalFactRule
} from '../citation/citation-detector'
import {
  referenceUndefinedRule,
  referenceEmptyUrlRule,
  referenceMalformedUrlRule,
  referenceBrokenAnchorRule,
  referenceDuplicateIdRule,
  referenceUnusedRule,
  referenceDuplicateAnchorRule
} from '../reference/markdown-reference'

type RuntimeRulesConfig = Pick<AppConfig, 'ngWords' | 'terminology' | 'citation'>

/** Keep original insertion order: rule behavior and test fixtures depend on it. */
function buildBuiltinRules(config: RuntimeRulesConfig): CoreRule[] {
  return [
    fullWidthSpaceRule,
    unnecessarySpaceRule,
    invisibleSeparatorRule,
    punctuationRule,
    repeatedPunctuationRule,
    bracketsRule,
    alnumWidthRule,
    katakanaLongVowelRule,
    unitNotationConsistencyRule,
    versionNotationConsistencyRule,
    dateFormatConsistencyRule,
    createNgWordRule(() => config.ngWords),
    createTerminologyRule(() => config.terminology),
    redundancyRule,
    createCommonTypoRule(() => config.terminology),
    nominalizedActionRule,
    honorificConsistencyRule,
    meetingMinutesSectionsRule,
    businessDocumentStructureRule,
    unnecessaryCushionRule,
    blockquoteSpacingRule,
    blockquoteBlankLinesRule,
    repeatedPhraseRule,
    repeatedSentenceEndingRule,
    doubleHonorificRule,
    honorificRequestRule,
    kudasaiHiraganaRule,
    doubledObjectParticleRule,
    tautologyRule,
    ambiguityRule,
    doubleNegativeRule,
    raNukiRule,
    saIreRule,
    weakSpecificationRule,
    unclearRequirementRule,
    vagueQuantityRule,
    createExcessiveAbbreviationRule(() => config.terminology),
    mixedToneRule,
    crossParagraphToneRule,
    consecutiveConjunctionRule,
    additiveConjunctionDensityRule,
    mixedConjunctionDensityRule,
    commaCountRule,
    sentenceSplitRule,
    particleNoChainRule,
    missingTerminalPeriodRule,
    maxKanjiContinuousLengthRule,
    nonJoyoKanjiRule,
    clauseCommaRule,
    dateWeekdayRule,
    reversedDateRangeRule,
    reversedNumberRangeRule,
    ambiguousRangeBoundaryRule,
    overgeneralizationRule,
    repeatedModifierRule,
    excessiveModificationRule,
    duplicateSentenceRule,
    orderedListNumberingRule,
    tableColumnsRule,
    unclosedCodeFenceRule,
    emptyTableCellRule,
    emptyLinkTextRule,
    genericLinkTextRule,
    uncheckedTaskItemRule,
    listCountMismatchRule,
    ambiguousSubjectRule,
    nestedClauseRule,
    unresolvedReferenceRule,
    paragraphDensityRule,
    paragraphSplitRule,
    headingOrderRule,
    duplicateHeadingRule,
    emptyHeadingRule,
    emphasisDensityRule,
    longHeadingRule,
    createCitationNumberRule(() => config.citation),
    createCitationComparisonRule(() => config.citation),
    createCitationExternalFactRule(() => config.citation),
    referenceUndefinedRule,
    referenceEmptyUrlRule,
    referenceMalformedUrlRule,
    referenceBrokenAnchorRule,
    referenceDuplicateIdRule,
    referenceUnusedRule,
    referenceDuplicateAnchorRule
  ]
}

/** Metadata only. Rule description/options are independent of user settings. */
const metadataRules = buildBuiltinRules({
  ngWords: [],
  terminology: [],
  citation: { scope: 'paragraph', detectNumbers: true, detectComparison: true, detectExternalFact: true }
})

const metadata: RuleManifest[] = metadataRules.map((rule) => ({
  id: rule.id,
  providerId: 'builtin',
  source: 'core',
  category: rule.category,
  tier: rule.tier,
  description: rule.description,
  defaultSeverity: rule.defaultSeverity,
  ...(rule.optionDefs === undefined ? {} : { optionDefs: structuredClone(rule.optionDefs) })
}))

export const builtinRuleProvider: RuleProvider = {
  id: 'builtin',

  listManifests() {
    return metadata.map((manifest) => structuredClone(manifest))
  },

  createRules(config) {
    return buildBuiltinRules(config)
  }
}
