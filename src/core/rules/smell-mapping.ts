/**
 * Prose Smell分類マッピング — SchneeWrite構想の文章スメル体系。
 *
 * 既存のルールカテゴリ（style/wording/typography等）は維持しつつ、
 * Smellタグをメタデータとして追加する。これによりSettings UIや
 * 既存テストへの影響を最小限に抑えつつ、DiagnosticsPanelでの
 * Smell別フィルタリングやバッジ表示を実現する。
 */

/** 検出済みのProse Smell ID */
export type ProseSmellId =
  | 'long-sentence'
  | 'dense-paragraph'
  | 'redundant-expression'
  | 'nested-clause'
  | 'duplicated-statement'
  | 'mixed-terminology'
  | 'mixed-tone'
  | 'nominalized-action'
  | 'double-honorific'
  // Phase 2-3 で追加予定:
  | 'ambiguous-subject'
  | 'unresolved-reference'
  | 'weak-specification'
  | 'unclear-requirement'
  | 'excessive-abbreviation'
  | 'paraphrase-candidate'
  | 'list-candidate'
  | 'noun-chain'
  | 'excessive-emphasis'
  | 'long-heading'
  | 'ambiguous-range'
  | 'overgeneralization'
  | 'repeated-modifier'

/** Smell ID → 表示ラベル・説明 */
export const PROSE_SMELL_META: Record<ProseSmellId, { label: string; description: string }> = {
  'long-sentence': { label: '長い文', description: '一文が長く、情報が詰め込まれています' },
  'dense-paragraph': { label: '密集段落', description: '段落内の文数が多く、情報の整理が必要です' },
  'redundant-expression': { label: '冗長表現', description: '簡潔にできる表現があります' },
  'nested-clause': { label: '入れ子構造', description: '条件・修飾の入れ子が深く、理解負荷が高い可能性があります' },
  'duplicated-statement': { label: '重複表現', description: '同じ内容やフレーズの繰り返しがあります' },
  'mixed-terminology': { label: '用語混在', description: '同一概念の表記が統一されていません' },
  'mixed-tone': { label: '文体混在', description: 'だ・である/です・ますが混在しています' },
  'nominalized-action': { label: '名詞化動詞', description: '動詞が名詞化されており、直接的な表現に改善できる可能性があります' },
  'double-honorific': { label: '二重敬語', description: '過剰な敬語表現が含まれています' },
  'ambiguous-subject': { label: '曖昧な主語', description: '主語が不明確です' },
  'unresolved-reference': { label: '不明な参照先', description: '指示語の参照先が曖昧です' },
  'weak-specification': { label: '曖昧な要件', description: '基準が曖昧な要求があります' },
  'unclear-requirement': { label: '不明確な要件', description: '要求が確定していない・判定できない箇所があります' },
  'excessive-abbreviation': { label: '略語多用', description: '未定義の略語が多く使われています' },
  'paraphrase-candidate': { label: '言い換え候補', description: 'より平易な言い換えができる表現があります' },
  'list-candidate': { label: '箇条書き候補', description: '並列した名詞の列挙は箇条書きにできます' },
  'noun-chain': { label: '名詞の連鎖', description: '名詞が連続して区切りが分かりにくい箇所があります' },
  'excessive-emphasis': { label: '強調の過剰', description: '強調・絵文字が多用され、視覚的ノイズになっています' },
  'long-heading': { label: '長い見出し', description: '見出しが長く、目次やアウトラインで要点をつかみにくい状態です' },
  'ambiguous-range': { label: '曖昧な範囲', description: '範囲・境界の基準が不明確です' },
  'overgeneralization': { label: '過剰な一般化', description: '根拠のない断定・全称表現がある可能性があります' },
  'repeated-modifier': { label: '強調語の重複', description: '強調語・程度副詞が隣接して重複しています' },
} as const

/** ルールID → Prose Smell ID のマッピング。1つのルールが複数のSmellに対応することはない。 */
const RULE_TO_SMELL: ReadonlyMap<string, ProseSmellId> = new Map([
  ['style/sentence-length', 'long-sentence'],
  ['style/sentence-split', 'long-sentence'],
  ['style/paragraph-density', 'dense-paragraph'],
  ['style/paragraph-split', 'dense-paragraph'],
  ['wording/redundancy', 'redundant-expression'],
  ['wording/repeated-phrase', 'duplicated-statement'],
  ['style/consecutive-conjunction', 'duplicated-statement'],
  ['style/additive-conjunction-density', 'duplicated-statement'],
  ['style/mixed-conjunction-density', 'duplicated-statement'],
  ['wording/terminology', 'mixed-terminology'],
  ['style/mixed-tone', 'mixed-tone'],
  ['style/cross-paragraph-tone', 'mixed-tone'],
  ['wording/nominalized-action', 'nominalized-action'],
  ['wording/double-honorific', 'double-honorific'],
  ['style/weak-specification', 'weak-specification'],
  ['style/vague-quantity', 'weak-specification'],
  ['style/unclear-requirement', 'unclear-requirement'],
  ['style/excessive-abbreviation', 'excessive-abbreviation'],
  ['style/ambiguous-subject', 'ambiguous-subject'],
  ['style/nested-clause', 'nested-clause'],
  ['style/unresolved-reference', 'unresolved-reference'],
  // NLP (形態素解析) 由来の診断も同じスメル体系で横断的に扱う
  ['wording/simple-ppdb', 'paraphrase-candidate'],
  ['style/enumeration-list', 'list-candidate'],
  ['wording/particle-repetition-morph', 'duplicated-statement'],
  ['style/duplicate-sentence', 'duplicated-statement'],
  ['style/noun-chain-morph', 'noun-chain'],
  ['style/max-kanji-continuous-length', 'noun-chain'],
  ['markdown/emphasis-density', 'excessive-emphasis'],
  ['markdown/long-heading', 'long-heading'],
  ['style/ambiguous-range-boundary', 'ambiguous-range'],
  ['wording/overgeneralization', 'overgeneralization'],
  ['wording/repeated-modifier', 'repeated-modifier'],
  ['style/excessive-modification', 'repeated-modifier'],
])

/** ルールIDからProse Smell IDを取得する。該当なしの場合は undefined を返す。 */
export function getProseSmellForRule(ruleId: string): ProseSmellId | undefined {
  return RULE_TO_SMELL.get(ruleId)
}

/** 現在実装済みのSmell ID一覧 */
export const IMPLEMENTED_SMELLS: readonly ProseSmellId[] = [
  'long-sentence',
  'dense-paragraph',
  'redundant-expression',
  'duplicated-statement',
  'mixed-terminology',
  'mixed-tone',
  'nominalized-action',
  'double-honorific',
  'weak-specification',
  'unclear-requirement',
  'excessive-abbreviation',
  'ambiguous-subject',
  'nested-clause',
  'unresolved-reference',
  'paraphrase-candidate',
  'list-candidate',
  'noun-chain',
  'excessive-emphasis',
  'long-heading',
  'ambiguous-range',
  'overgeneralization',
  'repeated-modifier',
] as const
