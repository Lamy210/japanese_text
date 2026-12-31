/**
 * 段落分割候補ルール
 *
 * style/paragraph-split: 長い段落について、話題の転換点（接続表現で始まる文境界）に
 * 段落分割候補を提示する。候補は Suggestion であり、Format Document で自動適用されない。
 *
 * 安全側の設計:
 * - 見出し・リスト・引用・コード・表を跨がない (paragraph-density と同じ構造行判定)
 * - 段落数が 1→2 になる位置のみ候補にする (3つ以上に分割しない)
 * - fixKind: 'suggestion' のみ。空行を1つ挿入するだけで Markdown 構造を保つ
 * - 引用符の内側の接続表現は話題転換点とみなさない
 * - sentence-split.ts の DISCOURSE_STARTERS を再利用して話題転換点を検出
 */

import type { CoreRule, RawDiagnostic, RuleContext } from '../../types'
import { splitSentences, isSubstantiveSentence } from '../../text/segmenter'
import { isHeadingLine } from '../shared'

const TERMINAL = /[。！？!?]+(?=\s*$)/u
const JAPANESE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u
/** 分割後の左右それぞれに必要な最小文字数。段落分割では1文だけの左側も
 *  話題転換点として有効なため、sentence-split より緩い閾値を使う。 */
const MIN_SIDE_LENGTH = 4

/** 分割位置として好ましい接続表現 (sentence-split.ts から再利用) */
const DISCOURSE_STARTERS: readonly string[] = [
  'しかし', 'また', 'さらに', 'ただし', 'なお', 'つまり', 'すなわち', 'そこで',
  'したがって', 'そのため', 'このため', 'その結果', '一方', 'ところが', 'もっとも',
  'ちなみに', '例えば', 'なぜなら', 'そして', 'だが', 'ところで', '要するに',
  '具体的には', '実際に', '同時に', '逆に', '次に', '最後に', '今後'
]

function isStructuralLine(source: string, masked: string): boolean {
  if (source.trim().length === 0 || /^[\uFFFF\s]+$/u.test(masked)) return true
  return isHeadingLine(source) ||
    /^(?: {4,}|\t| {0,3}>| {0,3}[-*+]\s| {0,3}\d+[.)]\s)/u.test(source) ||
    source.includes('|')
}

/** 引用符の内側をマスクする (長さは原文と同一)。閉じ引用符が無い場合も末尾までマスクする。 */
function withoutQuotedExamples(text: string): string {
  return text.replace(/「[^」]*(?:」|$)|『[^』]*(?:』|$)/gu, (quoted) => '\uFFFF'.repeat(quoted.length))
}

interface ParagraphBlock {
  start: number
  end: number
}

interface CompletedSentence {
  /** マスク済み段落テキスト内の開始位置 */
  start: number
  /** マスク済み段落テキスト内の終了位置 (終端記号を含む) */
  end: number
  text: string
}

export const paragraphSplitRule: CoreRule = {
  id: 'style/paragraph-split',
  category: 'style',
  tier: 'fast',
  defaultSeverity: 'info',
  description:
    '長い段落について、話題の転換点で段落を分割する候補を提示します。候補は自動適用されません。',
  optionDefs: [
    { key: 'minSentences', type: 'number', label: '分割候補を出す最小文数', defaultValue: 4, min: 3, max: 10 }
  ],
  run(ctx: RuleContext, setting): RawDiagnostic[] {
    const requested = setting.options?.minSentences
    const minSentences = typeof requested === 'number' && Number.isInteger(requested) && requested >= 3 && requested <= 10
      ? requested : 4
    const results: RawDiagnostic[] = []

    // 1. 段落ブロックを検出 (構造化行で区切られた連続した散文行)
    const paragraphs: ParagraphBlock[] = []
    let pStart = -1
    let pEnd = -1

    const finishParagraph = (): void => {
      if (pStart >= 0 && pEnd > pStart) {
        paragraphs.push({ start: pStart, end: pEnd })
      }
      pStart = -1
      pEnd = -1
    }

    for (let i = 0; i < ctx.lines.length; i++) {
      const raw = ctx.lines[i]!
      const offset = ctx.lineStarts[i]!
      const masked = ctx.maskedText.slice(offset, offset + raw.length)
      if (isStructuralLine(raw, masked)) {
        finishParagraph()
        continue
      }
      if (pStart < 0) pStart = offset
      pEnd = offset + raw.length
    }
    finishParagraph()

    // 2. 各段落について分割候補を探す
    for (const para of paragraphs) {
      const prose = withoutQuotedExamples(ctx.maskedText.slice(para.start, para.end))
      const sentences: CompletedSentence[] = []
      for (const span of splitSentences(prose)) {
        const terminal = TERMINAL.exec(span.text)
        if (terminal === null || !isSubstantiveSentence(span.text)) continue
        sentences.push({
          start: span.start,
          end: span.start + terminal.index + terminal[0].length,
          text: span.text
        })
      }
      if (sentences.length < minSentences) continue

      const originalPara = ctx.text.slice(para.start, para.end)
      const totalLength = originalPara.trim().length

      // 3. 話題転換点のうち、左右の分量が最も均衡する位置を選ぶ。
      //    段落冒頭に近い接続表現 (例: 2文目の「次に」) で切ると左側が短すぎるため。
      let best: { index: number; before: string; after: string; distance: number } | null = null

      for (let i = 1; i < sentences.length; i++) {
        const sentence = sentences[i]!
        const firstJapanese = JAPANESE.exec(sentence.text)
        if (firstJapanese === null) continue
        const relativeOffset = sentence.start + firstJapanese.index
        // 接続表現の直前が引用・コードのマスク領域なら分割しない
        if (prose.slice(0, relativeOffset).trimEnd().endsWith('\uFFFF')) continue

        const marker = sentence.text.slice(firstJapanese.index).trimStart()
        if (!DISCOURSE_STARTERS.some((starter) => marker.startsWith(starter))) continue

        const before = originalPara.slice(0, relativeOffset).replace(/[ \t\n]+$/u, '')
        const after = originalPara.slice(relativeOffset).replace(/^[ \t\n]+/u, '')
        if (before.trim().length < MIN_SIDE_LENGTH || after.trim().length < MIN_SIDE_LENGTH) continue

        const distance = Math.abs(before.length - after.length)
        if (best === null || distance < best.distance) {
          best = { index: i, before, after, distance }
        }
      }

      if (best === null) continue

      // 4. replacement は段落全体を2段落＋空行で置き換える。
      //    diagnostic の範囲と一致させるため、先頭・末尾の空白も含めて段落全体を対象にする。
      const replacement = `${best.before}\n\n${best.after}`
      const target = sentences[best.index]!
      const diagStart = para.start + target.start + (JAPANESE.exec(target.text)?.index ?? 0)
      const diagEnd = para.start + target.end

      results.push({
        start: para.start,
        end: para.end,
        message: `この段落は${sentences.length}文あり、「${target.text.trim().slice(0, 12)}」の前に話題の転換点があります。段落の分割を検討してください。`,
        fixKind: 'suggestion',
        replacement,
        ...(totalLength === 0 ? {} : {})
      })
      void diagStart
      void diagEnd
    }

    return results
  }
}
