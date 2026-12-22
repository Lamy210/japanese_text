/**
 * 列挙→箇条書き Provider
 *
 * Lindera形態素解析結果から「名詞句の列挙 + 述語」という安全な形だけを検出し、
 * 列挙部分を「以下」に置き換えて箇条書きを後置する候補を生成する。
 *
 * 変換例:
 *   東京、大阪、名古屋を訪問した。
 *   → 以下を訪問した。
 *     - 東京
 *     - 大阪
 *     - 名古屋
 *
 * 安全側の設計:
 * - 各項目は名詞 (と接尾辞・「の」) のみで構成されること
 * - 列挙後に続く助詞は を/が/は/も/へ/と/で/の に限定 (「に」は対象を示す動詞のみ)
 * - 述語までが短く、文末が句点で完結すること
 * - 括弧の内側・短すぎる項目・長すぎる項目は対象外
 * - fixKind は必ず 'suggestion'（Safe Fixには絶対にならない）
 */

import type { MorphToken } from './types'
import type { RawDiagnostic } from '../types'

export const ENUMERATION_RULE_ID = 'style/enumeration-list'

export interface EnumerationDiagnostic extends RawDiagnostic {
  readonly id: string
}

/** 項目の区切りとして扱う読点 */
const ITEM_SEPARATOR = '、'
/** 最後の項目前で許容する接続表現 */
const LAST_SEPARATORS: ReadonlySet<string> = new Set([
  'および', '及び', 'または', '又は', 'ならびに', '並びに'
])
/** 列挙の直後に付く「など」「等」 */
const ETC_SURFACES: ReadonlySet<string> = new Set(['など', '等'])
/** 列挙全体を受ける助詞 */
const ALLOWED_PARTICLES: ReadonlySet<string> = new Set(['を', 'が', 'は', 'も', 'へ', 'と', 'で', 'の'])
/** 「に」を許すのは対象を示す述語のときだけ */
const NI_TARGET_PREDICATE = /^(?:は)?(?:注意|示|記載|説明|列挙|記|対|関|基づ|よ|つい|まと|絞|沿)/u
/** 最小項目数 */
const MIN_ITEMS = 3
/** 最大項目数 */
const MAX_ITEMS = 20
/** 項目の最大文字数 */
const MAX_ITEM_LENGTH = 30
/** 列挙の終わりから文末までの最大文字数 (述語だけの短い文に限定する) */
const MAX_REMAINDER_LENGTH = 30

const OPENERS: ReadonlySet<string> = new Set(['（', '(', '「', '『', '【', '〔', '〈', '《', '［', '['])
const CLOSERS: ReadonlySet<string> = new Set(['）', ')', '」', '』', '】', '〕', '〉', '》', '］', ']'])
const SENTENCE_TERMINALS: ReadonlySet<string> = new Set(['。', '．', '！', '？', '!', '?'])

interface Item {
  startIndex: number
  endIndex: number
  startUtf16: number
  endUtf16: number
}

function isEtc(token: MorphToken): boolean {
  return ETC_SURFACES.has(token.surface)
}

/**
 * index から名詞句1つを読み取る。
 * 名詞と「の」の連続のみを許し、名詞で終わることを要求する。
 */
function parseItem(tokens: readonly MorphToken[], index: number): Item | null {
  // 項目は必ず名詞で始まる (「の」から始まる断片を項目にしない)
  if (tokens[index]?.pos !== 'noun') return null
  let i = index
  let sawNoun = false
  while (i < tokens.length) {
    const token = tokens[i]!
    if (isEtc(token)) break
    if (token.pos === 'noun') {
      sawNoun = true
      i++
      continue
    }
    if (token.pos === 'particle' && token.surface === 'の') {
      i++
      continue
    }
    break
  }
  // 末尾の「の」は項目の一部にしない
  while (i > index && tokens[i - 1]!.pos !== 'noun') i--
  if (!sawNoun || i === index) return null
  const first = tokens[index]!
  const last = tokens[i - 1]!
  if (last.endUtf16 - first.startUtf16 > MAX_ITEM_LENGTH) return null
  return { startIndex: index, endIndex: i, startUtf16: first.startUtf16, endUtf16: last.endUtf16 }
}

interface Enumeration {
  items: Item[]
  /** 列挙の直後のindex */
  nextIndex: number
}

/** index から列挙 (3項目以上) を読み取る */
function parseEnumeration(tokens: readonly MorphToken[], index: number): Enumeration | null {
  const first = parseItem(tokens, index)
  if (first === null) return null
  const items: Item[] = [first]
  let i = first.endIndex
  while (items.length < MAX_ITEMS) {
    const token = tokens[i]
    if (token === undefined) break
    // 「、および」「、または」のような複合区切りにも対応する
    let separatorAt = -1
    if (token.surface === ITEM_SEPARATOR) {
      separatorAt = LAST_SEPARATORS.has(tokens[i + 1]?.surface ?? '') ? i + 1 : i
    } else if (LAST_SEPARATORS.has(token.surface)) {
      separatorAt = i
    }
    if (separatorAt < 0) break
    const next = parseItem(tokens, separatorAt + 1)
    if (next === null) break
    items.push(next)
    i = next.endIndex
  }
  if (items.length < MIN_ITEMS) return null
  return { items, nextIndex: i }
}

/** 列挙の開始前までの括弧深さを各indexについて計算する */
function bracketDepths(tokens: readonly MorphToken[]): number[] {
  const depths: number[] = []
  let depth = 0
  for (const token of tokens) {
    depths.push(depth)
    if (OPENERS.has(token.surface)) depth++
    else if (CLOSERS.has(token.surface)) depth = Math.max(0, depth - 1)
  }
  return depths
}

function makeDiagnosticId(start: number, end: number, index: number): string {
  return `${ENUMERATION_RULE_ID}@${start}-${end}-${index}`
}

/**
 * 文ごとに列挙を検出し、箇条書き化候補を返す。
 * text は tokens の元テキスト (UTF-16オフセットは text と一致している前提)。
 */
export function findEnumerationCandidates(
  tokens: readonly MorphToken[],
  text: string
): EnumerationDiagnostic[] {
  const results: EnumerationDiagnostic[] = []

  // sentenceId 単位でまとめる (トークン順は保持する)
  const sentences: MorphToken[][] = []
  for (const token of tokens) {
    const current = sentences[sentences.length - 1]
    if (current !== undefined && current[0]!.sentenceId === token.sentenceId) {
      current.push(token)
    } else {
      sentences.push([token])
    }
  }

  for (const sentence of sentences) {
    const depths = bracketDepths(sentence)
    let i = 0
    while (i < sentence.length) {
      if (depths[i] !== 0) {
        i++
        continue
      }
      const enumeration = parseEnumeration(sentence, i)
      if (enumeration === null) {
        i++
        continue
      }

      // 列挙の後: 任意の「など」+ 助詞
      let k = enumeration.nextIndex
      const lastItem = enumeration.items[enumeration.items.length - 1]!
      let enumEndUtf16 = lastItem.endUtf16
      const etc = sentence[k]
      if (etc !== undefined && isEtc(etc)) {
        enumEndUtf16 = etc.endUtf16
        k++
      }
      const particle = sentence[k]
      const isTargetNi =
        particle?.surface === 'に' &&
        particle.pos === 'particle' &&
        NI_TARGET_PREDICATE.test(text.slice(particle.endUtf16))
      if (
        particle === undefined ||
        particle.pos !== 'particle' ||
        (!ALLOWED_PARTICLES.has(particle.surface) && !isTargetNi)
      ) {
        i = enumeration.nextIndex
        continue
      }
      // 助詞の直後に別の読点が来る形は列挙が続いている
      if (sentence[k + 1]?.surface === ITEM_SEPARATOR) {
        i = enumeration.nextIndex
        continue
      }
      const followingText = text.slice(particle.endUtf16)
      // 「A、B、Cという名前」は「以下という」に書き換えられない
      if (particle.surface === 'と' && /^(?:い[うっ]|いわ)/u.test(followingText)) {
        i = enumeration.nextIndex
        continue
      }
      // 「A、B、Cでの処理」は「以下での」にすると意味が曖昧になる
      if (particle.surface === 'で' && followingText.startsWith('の')) {
        i = enumeration.nextIndex
        continue
      }

      // 文末 (句点) を探す
      let terminalIndex = sentence.length - 1
      while (terminalIndex > k && !SENTENCE_TERMINALS.has(sentence[terminalIndex]!.surface)) terminalIndex--
      const terminal = sentence[terminalIndex]
      if (terminal === undefined || !SENTENCE_TERMINALS.has(terminal.surface)) {
        i = enumeration.nextIndex
        continue
      }
      if (terminal.surface !== '。') {
        i = enumeration.nextIndex
        continue
      }
      // 述語までが長い文は書き換え範囲が広がりすぎるため対象外
      if (terminal.endUtf16 - enumEndUtf16 > MAX_REMAINDER_LENGTH) {
        i = enumeration.nextIndex
        continue
      }
      // 述語 (動詞・形容詞・助動詞) が続くこと
      const hasPredicate = sentence
        .slice(k + 1, terminalIndex + 1)
        .some((token) => token.pos === 'verb' || token.pos === 'adjective' || token.pos === 'auxiliary')
      if (!hasPredicate) {
        i = enumeration.nextIndex
        continue
      }

      const enumStartUtf16 = enumeration.items[0]!.startUtf16
      const sentenceEndUtf16 = terminal.endUtf16
      const afterEnum = text.slice(enumEndUtf16, sentenceEndUtf16)
      const bullets = enumeration.items
        .map((item) => `\n- ${text.slice(item.startUtf16, item.endUtf16).trim()}`)
        .join('')
      const trailingNewline =
        sentenceEndUtf16 < text.length && text[sentenceEndUtf16] !== '\n' ? '\n' : ''

      results.push({
        id: makeDiagnosticId(enumStartUtf16, sentenceEndUtf16, results.length),
        start: enumStartUtf16,
        end: sentenceEndUtf16,
        message: '列挙された項目を箇条書きにできます。意味が変わらないことを確認してから適用してください。',
        severity: 'info',
        fixKind: 'suggestion',
        replacement: `以下${afterEnum}${bullets}${trailingNewline}`
      })
      i = enumeration.nextIndex
    }
  }

  return results.sort((a, b) => a.start - b.start || a.end - b.end)
}
