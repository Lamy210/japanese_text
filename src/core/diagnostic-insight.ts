/**
 * 診断インスペクタ用の説明生成。
 *
 * 既存の Diagnostic が持つ情報（ルールID・重要度・修正種別・スメル分類）から、
 * 問題の種類・読み手への影響・改善の効果・意味変更リスク・信頼度を導出する。
 * 追加の解析は行わず、既存の診断結果を読みやすく説明するための純粋関数。
 */
import type { Diagnostic } from './types'
import { getProseSmellForRule, PROSE_SMELL_META, type ProseSmellId } from './rules/smell-mapping'

export type SemanticRisk = 'none' | 'low' | 'medium'
export type InsightConfidence = 'high' | 'medium' | 'low'

export interface DiagnosticInsight {
  readonly category: string
  readonly impact: string
  readonly effect: string
  readonly semanticRisk: SemanticRisk
  readonly semanticRiskLabel: string
  readonly confidence: InsightConfidence
  readonly confidenceLabel: string
}

const RISK_LABELS: Record<SemanticRisk, string> = {
  none: 'なし（表記の機械的修正または確認のみ）',
  low: '低（文脈で意図が変わる可能性は低い）',
  medium: '中（意味が変わる可能性があるため差分を確認）'
}

const CONFIDENCE_LABELS: Record<InsightConfidence, string> = {
  high: '高',
  medium: '中',
  low: '低（確認候補）'
}

const SMELL_IMPACT: Record<ProseSmellId, string> = {
  'long-sentence': '一文が長く、読み手が係り先を追う負荷が高くなります。',
  'dense-paragraph': '段落に情報が詰まり、要点を把握しづらくなります。',
  'redundant-expression': '冗長な表現が理解を遅らせ、要点が埋もれます。',
  'nested-clause': '条件や修飾の入れ子が深く、解釈に時間がかかります。',
  'duplicated-statement': '同じ内容の繰り返しで、何が新しい情報か分かりにくくなります。',
  'mixed-terminology': '同じ概念の表記が揺れ、読み手が別の用語と誤解する可能性があります。',
  'mixed-tone': '文体の混在で読み心地が不安定になり、内容への集中を妨げます。',
  'nominalized-action': '動作が名詞化され、誰が何をするのかが見えにくくなります。',
  'double-honorific': '過剰な敬語は不自然に映り、内容の信頼感を下げることがあります。',
  'ambiguous-subject': '主語が分かりにくく、誤読や確認の往復が発生しやすくなります。',
  'unresolved-reference': '参照先が不明で、読み手が前後を探す必要があります。',
  'weak-specification': '基準が曖昧で、実装や確認の判断が人によって分かれます。',
  'unclear-requirement': '要件が未確定で、合意形成や完了判定が難しくなります。',
  'excessive-abbreviation': '未定義の略語が読み手の理解を妨げます。',
  'paraphrase-candidate': '言い換えると簡潔で分かりやすくなる可能性があります。',
  'list-candidate': '箇条書きにすると比較・把握しやすくなります。',
  'noun-chain': '名詞の連続で語の区切りが分かりにくくなります。',
  'excessive-emphasis': '強調や絵文字の多用が視覚的なノイズとなり、内容への集中を妨げます。',
  'long-heading': '見出しが長く、目次やアウトラインで要点を素早く把握できません。',
  'ambiguous-range': '範囲や境界の基準が不明確で、解釈が人によって分かれます。',
  'overgeneralization': '根拠のない断定は例外を見落とし、信頼性を損なう可能性があります。',
  'repeated-modifier': '強調語の重複は冗長で、主張の輪郭をぼかします。'
}

const CATEGORY_PREFIX: Readonly<Record<string, string>> = {
  style: '文章スタイル',
  wording: '語彙・表現',
  typography: '表記・体裁',
  markdown: 'Markdown',
  reference: '参照・リンク'
}

/** ルール固有の「改善の効果」。未登録ルールは修正種別に応じた汎用説明に落とす。 */
const RULE_EFFECTS: Readonly<Record<string, string>> = {
  'wording/redundancy': '重複した語句を削ることで、要点が伝わりやすくなります。',
  'wording/repeated-phrase': '同じ接続表現の繰り返しを整理すると、文のつながりが分かりやすくなります。',
  'wording/tautology': '同じ意味の語の重複を解消すると、記述が引き締まります。',
  'wording/double-honorific': '過剰な敬語を整理すると、自然で信頼感のある表現になります。',
  'wording/honorific-request': '一般的な依頼表現に揃えると、読み手が意図をすぐ理解できます。',
  'wording/ra-nuki': '標準的な可能表現に直すと、書き言葉としての正確さが上がります。',
  'wording/sa-ire': '不要な「さ」を除いた使役形に直すと、文法上の違和感がなくなります。',
  'wording/common-typo': '誤記の可能性がある表記を正すと、読み手の混乱を防げます。',
  'wording/particle-repetition-morph': '連続した不要な助詞を取り除くと、文の構造が読み取りやすくなります。',
  'style/sentence-split': '長い文を区切ると、係り先が追いやすく誤読を減らせます。',
  'style/particle-no-chain': '「の」の連鎖をほどくと、どの語が何を修飾しているか明確になります。',
  'style/paragraph-density': '段落を分けると、話題の切り替わりが伝わりやすくなります。',
  'style/paragraph-split': '段落を分けると、話題の切り替わりが伝わりやすくなります。',
  'style/repeated-sentence-ending': '文末表現に変化を付けると、単調さが減り読み進めやすくなります。',
  'style/sentence-length': '文を短くすると、読み手の理解負荷を下げられます。',
  'style/weak-specification': '判断基準を具体的に書くと、実装や確認のばらつきを防げます。',
  'style/unclear-requirement': '要件を確定させると、合意形成と完了判定がしやすくなります。',
  'style/enumeration-list': '列挙を箇条書きにすると、項目の比較と抜け漏れ確認がしやすくなります。',
  'style/vague-quantity': '数値や範囲を具体化すると、読み手が規模を正確に把握できます。',
  'typography/punctuation': '句読点を統一すると、文の区切りが伝わりやすくなります。',
  'typography/repeated-punctuation': '連続した句読点を整理すると、表記の揺れや入力ミスを防げます。',
  'markdown/table-columns': '表の列数を揃えると、Markdown として正しく表示されます。',
  'markdown/ordered-list-numbering': '項番を揃えると、手順の抜けや順序の誤解を防げます。',
  'wording/simple-ppdb': 'より簡潔で一般的な言い回しにすると、読み手の負担を減らせます。'
}

function effectOf(d: Diagnostic): string {
  const ruleEffect = RULE_EFFECTS[d.ruleId]
  if (ruleEffect !== undefined) {
    if (d.fixKind === 'safe') return `${ruleEffect}安全に修正できます。`
    if (d.fixKind === 'suggestion' && d.replacement !== undefined) {
      return `${ruleEffect}適用前に差分を確認してください。`
    }
    return ruleEffect
  }
  if (d.fixKind === 'safe') return '表記の揺れや明確な誤りを安全に修正できます。'
  if (d.fixKind === 'suggestion' && d.replacement !== undefined) {
    return '修正候補を適用すると簡潔さや読みやすさが改善する可能性があります。適用前に差分を確認してください。'
  }
  return '指摘を確認して書き換えると、読み手の理解負荷や誤読のリスクを下げられます。'
}

function categoryOf(ruleId: string): string {
  const prefix = ruleId.split('/')[0] ?? ''
  return CATEGORY_PREFIX[prefix] ?? 'その他'
}

function semanticRiskOf(d: Diagnostic): SemanticRisk {
  if (d.fixKind === 'safe') return 'none'
  if (d.fixKind === 'suggestion' && d.replacement !== undefined) return 'medium'
  return 'low'
}

function confidenceOf(d: Diagnostic): InsightConfidence {
  if (d.fixKind === 'safe' || d.severity === 'error' || d.source === 'textlint') return 'high'
  if (d.severity === 'warning') return 'medium'
  return 'low'
}

export function describeDiagnostic(d: Diagnostic): DiagnosticInsight {
  const smell = getProseSmellForRule(d.ruleId)
  const impact = smell !== undefined
    ? SMELL_IMPACT[smell]
    : '表記や構造の問題により、読み手の理解が妨げられる可能性があります。'
  const semanticRisk = semanticRiskOf(d)
  const confidence = confidenceOf(d)
  return {
    category: smell !== undefined ? PROSE_SMELL_META[smell].label : categoryOf(d.ruleId),
    impact,
    effect: effectOf(d),
    semanticRisk,
    semanticRiskLabel: RISK_LABELS[semanticRisk],
    confidence,
    confidenceLabel: CONFIDENCE_LABELS[confidence]
  }
}
