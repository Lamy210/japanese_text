/**
 * 文分割候補ルール
 *
 * style/sentence-split: 長い一文について、読点(、)のうち「前の節が文として
 * 完結し、後ろの節が新しい文として始められる」位置だけを分割候補にする。
 * 候補は Suggestion であり、Format Document で自動適用されることはない。
 *
 * 安全側の設計:
 * - 連用中止形 (〜し、〜であり、〜て、〜たり 等) の直後は分割しない
 * - 助詞・接続助詞・形式名詞で始まる後続節は分割しない
 * - 括弧・引用符の内側の読点は対象外
 * - Markdown見出し・引用ブロック・コード領域 (マスク済み) は対象外
 */

import type { CoreRule, RawDiagnostic, RuleContext } from '../../types'
import { MAX_ALTERNATIVE_LENGTH } from '../../config/schema'
import { splitSentences, isSubstantiveSentence } from '../../text/segmenter'
import { isHeadingLine } from '../shared'
import { isMarkdownBlockquoteAt, maskHonorificQuotedExamples } from './honorific-utils'

/** 一文に提示する候補の上限 */
const MAX_CANDIDATES = 3
/** 分割後の左側 (前の文) に必要な最小文字数 */
const MIN_LEFT = 8
/** 分割後の右側 (次の文) に必要な最小文字数 */
const MIN_RIGHT = 6

/** 文末として成立しやすい形。長いものを先に判定する */
const TERMINAL_ENDINGS: readonly string[] = [
  'であります', 'ではありません', 'ではない', 'でしょう', 'ましょう', 'ません',
  'でした', 'ました', 'です', 'ます',
  'である', 'だった', 'になる', 'になった',
  'している', 'していた',
  'する', 'した', 'なる', 'なった', 'できる', 'できた',
  'いる', 'いた', 'ある', 'あった', 'ない', 'なかった',
  'だ', 'たい', 'ください', 'べきだ', 'ことだ', 'ものだ'
]

/**
 * 後続へ係る形。この直後で分割すると文法的に壊れる。
 * 連用形のうち判別できないもの (い/り/え/き 等) も安全側で含める。
 */
const CONTINUATION_ENDINGS: readonly string[] = [
  'ながら', 'つつ', 'けれども', 'けれど', 'ので', 'のに', 'けど', 'から', 'より',
  'たり', 'だり', 'して', 'で', 'し', 'く', 'ず', 'て', 'へ', 'と', 'や', 'か',
  'の', 'ば', 'なら', 'が', 'を', 'に', 'は', 'も', 'い', 'り', 'え', 'き'
]

/** 新しい文として始められない後続節の開始。助詞・接続助詞・形式名詞 */
const CONTINUATION_STARTS: readonly string[] = [
  'は', 'が', 'を', 'に', 'で', 'へ', 'と', 'も', 'の', 'や', 'か',
  'から', 'ので', 'のに', 'けど', 'けれど', 'たり', 'し', 'て', 'って', 'ば', 'なら',
  'こと', 'もの', 'ため', 'とき', '場合', '際', 'とおり', 'ように', 'のか', 'のは', 'のが',
  'かどうか', 'べき', 'はず', 'わけ', 'つもり', '予定', '可能性', '必要'
]

/** 分割位置として好ましい接続表現 (候補の優先度付けに使う) */
const DISCOURSE_STARTERS: readonly string[] = [
  'しかし', 'また', 'さらに', 'ただし', 'なお', 'つまり', 'すなわち', 'そこで',
  'したがって', 'そのため', 'このため', 'その結果', '一方', 'ところが', 'もっとも',
  'ちなみに', '例えば', 'なぜなら', 'そして', 'だが', 'ところで', '要するに',
  '具体的には', '実際に', '同時に', '逆に', '次に', '最後に', '今後'
]

const OPENERS = new Set(['（', '(', '「', '『', '【', '〔', '〈', '《', '［', '['])
const CLOSERS = new Set(['）', ')', '」', '』', '】', '〕', '〉', '》', '］', ']'])

function endsWithAny(text: string, endings: readonly string[]): boolean {
  return endings.some((ending) => text.endsWith(ending))
}

function startsWithAny(text: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => text.startsWith(prefix))
}

interface Candidate {
  score: number
  comma: number
}

/**
 * 文 [start, end) 内の安全な分割位置を評価する。
 * scan は引用符マスク済みテキスト (長さは原文と同一)。
 */
function collectCandidates(scan: string, start: number, end: number): Candidate[] {
  const candidates: Candidate[] = []
  let depth = 0

  for (let i = start; i < end; i++) {
    const ch = scan[i]
    if (ch === undefined) continue
    if (OPENERS.has(ch)) {
      depth++
      continue
    }
    if (CLOSERS.has(ch)) {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (ch !== '、' || depth > 0) continue

    const left = scan.slice(start, i).trimEnd()
    const right = scan.slice(i + 1, end).trimStart()
    if (left.length < MIN_LEFT || right.length < MIN_RIGHT) continue
    // コード・引用などのマスク境界では分割しない
    if (left.endsWith('\uFFFF')) continue
    if (endsWithAny(left, CONTINUATION_ENDINGS)) continue
    if (startsWithAny(right, CONTINUATION_STARTS)) continue
    if (!endsWithAny(left, TERMINAL_ENDINGS)) continue
    // 「または」は選択の接続詞であり、「また」の分割対象と区別する
    if (right.startsWith('または')) continue
    // 「そのための」「一方の」などは後続名詞へ係るため分割しない
    if (/^(?:そのため|このため|一方|また|さらに)の/u.test(right)) continue

    const marker = DISCOURSE_STARTERS.some((starter) => right.startsWith(starter))
    // 文末が明確 (+2) で、接続表現が続く場合はさらに優先 (+3)。
    // 左右の長さが偏る候補はわずかに下げる。
    const score = 2 + (marker ? 3 : 0) - Math.abs(left.length - right.length) / 200
    candidates.push({ score, comma: i })
  }

  return candidates
}

function buildReplacement(original: string, start: number, end: number, comma: number): string {
  const before = original.slice(start, comma)
  const after = original.slice(comma + 1, end).replace(/^[ \t]+/u, '')
  return `${before}。${after}`
}

export const sentenceSplitRule: CoreRule = {
  id: 'style/sentence-split',
  category: 'style',
  tier: 'fast',
  description:
    '長い一文について、前の節が完結し次の節を新しい文として始められる読点の位置に、分割候補を提示します。候補は自動適用されません。',
  defaultSeverity: 'info',
  optionDefs: [
    { key: 'minLength', type: 'number', label: '分割候補を出す最小文長', defaultValue: 60, min: 20, max: 200 }
  ],
  run: (ctx: RuleContext, setting): RawDiagnostic[] => {
    const requested = setting.options?.minLength
    const minLength =
      typeof requested === 'number' && Number.isInteger(requested) && requested >= 20 && requested <= 200
        ? requested
        : 60
    const scan = maskHonorificQuotedExamples(ctx.maskedText)
    const results: RawDiagnostic[] = []

    for (const sentence of splitSentences(ctx.maskedText)) {
      if (!isSubstantiveSentence(sentence.text)) continue
      const length = sentence.text.trim().length
      if (length < minLength) continue

      // 見出し行は対象外
      const lineStart = ctx.maskedText.lastIndexOf('\n', sentence.start - 1) + 1
      const lineEndIndex = ctx.maskedText.indexOf('\n', sentence.start)
      const lineText = ctx.maskedText.slice(
        lineStart,
        lineEndIndex === -1 ? ctx.maskedText.length : lineEndIndex
      )
      if (isHeadingLine(lineText.replace(/\uFFFF/g, 'x'))) continue
      // 引用ブロック内の文は書き換えない
      if (isMarkdownBlockquoteAt(ctx, sentence.start)) continue

      const candidates = collectCandidates(scan, sentence.start, sentence.end)
        .sort((a, b) => b.score - a.score || a.comma - b.comma)
        .slice(0, MAX_CANDIDATES)
      if (candidates.length === 0) continue

      // 先頭候補を replacement とし、全候補を alternatives にも含める。
      // パネルの候補ピッカーは alternatives のみを列挙するため、
      // 先頭候補を拾えなくならないよう重複を許容する。
      // alternatives はエンジン側で MAX_ALTERNATIVE_LENGTH に切り詰められるため、
      // 上限を超える候補は alternatives から外す (replacement は切り詰められない)。
      const replacements = candidates.map((candidate) =>
        buildReplacement(ctx.text, sentence.start, sentence.end, candidate.comma)
      )
      const primary = replacements[0]!
      // primary が上限を超える場合は alternatives を出さない。
      // 出すとピッカー/ツールチップの先頭が primary でなくなり、到達できない候補が生まれる。
      const safeAlternatives = primary.length <= MAX_ALTERNATIVE_LENGTH
        ? replacements.filter((replacement) => replacement.length <= MAX_ALTERNATIVE_LENGTH)
        : []

      results.push({
        start: sentence.start,
        end: sentence.end,
        message: `一文が長いため（${length}文字）、意味の切れ目で分割できます。候補を確認し、必要な場合のみ適用してください。`,
        fixKind: 'suggestion',
        replacement: primary,
        ...(safeAlternatives.length === 0 ? {} : { alternatives: safeAlternatives })
      })
    }
    return results
  }
}
