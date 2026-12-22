/**
 * 文末表現の連続ルール
 *
 * style/repeated-sentence-ending: 同じ段落で同じ文末表現 (「しました」「しています」等) が
 * 連続する場合に、文末の変化や文の統合を促す。
 *
 * 安全側の設計:
 * - 3文字以上のひらがな/カタカナの文末だけを対象 (「です」「ます」のような
 *   丁寧体の基本文末は、連続しても珍しくないため対象外)
 * - 句点等で明示的に終わる文だけを対象
 * - 見出し・リスト・引用・表・コードは除外し、そこで連続を区切る
 * - 情報診断のみで自動修正はしない
 */

import type { CoreRule, RawDiagnostic, RuleContext } from '../../types'
import { splitSentences, isSubstantiveSentence } from '../../text/segmenter'

/** 文末として扱う最小文字数 */
const MIN_ENDING_LENGTH = 3
/** 文として扱う最小文字数 (短い掛け声を連続扱いしない) */
const MIN_SENTENCE_LENGTH = 8
/** 文末のひらがな/カタカナ/長音の連なり */
const ENDING_PATTERN = /([ぁ-ゖァ-ヺー]{2,8})$/u
const TERMINAL = /[。！？!?]$/u

interface EndingEntry {
  ending: string
  endingStart: number
}

/** 見出し・リスト・引用・表・コードなど著者の散文でない行 */
function shouldSkipLine(line: string): boolean {
  return line.trim().length === 0 ||
    /^(?: {4,}|\t| {0,3}>| {0,3}[-*+]\s| {0,3}\d+[.)]\s| {0,3}#{1,6}\s)/u.test(line) ||
    line.includes('|')
}

/** 文の文末表現とその開始offset。対象外なら null */
function endingOf(sentenceText: string, sentenceStart: number): EndingEntry | null {
  const trimmed = sentenceText.replace(/\s+$/u, '')
  if (!TERMINAL.test(trimmed)) return null
  const body = trimmed.replace(/[。！？!?]+$/u, '')
  if (body.length < MIN_SENTENCE_LENGTH) return null
  const match = ENDING_PATTERN.exec(body)
  if (match === null) return null
  const ending = match[1]!
  if (ending.length < MIN_ENDING_LENGTH) return null
  return { ending, endingStart: sentenceStart + body.length - ending.length }
}

export const repeatedSentenceEndingRule: CoreRule = {
  id: 'style/repeated-sentence-ending',
  category: 'style',
  tier: 'fast',
  defaultSeverity: 'info',
  description:
    '同じ段落で同じ文末表現 (「しました」「しています」等) が連続する場合に、文末の変化や文の統合を提案します。「です」「ます」だけの連続や、意味の判定は行いません。自動修正はしません。',
  optionDefs: [
    { key: 'max', type: 'number', label: '同じ文末が連続してよい文数', defaultValue: 3, min: 2, max: 8 }
  ],
  run(ctx: RuleContext, setting): RawDiagnostic[] {
    const requested = setting.options?.max
    const max =
      typeof requested === 'number' && Number.isInteger(requested) && requested >= 2 && requested <= 8
        ? requested
        : 3
    const results: RawDiagnostic[] = []
    let run: EndingEntry[] = []

    const flush = (): void => {
      if (run.length > max) {
        const anchor = run[max]!
        results.push({
          start: anchor.endingStart,
          end: anchor.endingStart + anchor.ending.length,
          message: `同じ文末表現「${anchor.ending}」が${run.length}文連続しています。文末を変化させるか、文を統合してください。`,
          fixKind: 'none'
        })
      }
      run = []
    }

    for (let i = 0; i < ctx.lines.length; i++) {
      const line = ctx.lines[i]!
      const offset = ctx.lineStarts[i]!
      if (shouldSkipLine(line)) {
        flush()
        continue
      }
      const maskedLine = ctx.maskedText.slice(offset, offset + line.length)
      for (const sentence of splitSentences(maskedLine)) {
        const source = ctx.text.slice(offset + sentence.start, offset + sentence.end)
        if (!isSubstantiveSentence(source)) {
          flush()
          continue
        }
        const entry = endingOf(
          ctx.maskedText.slice(offset + sentence.start, offset + sentence.end),
          offset + sentence.start
        )
        if (entry === null) {
          flush()
          continue
        }
        if (run.length > 0 && run[0]!.ending !== entry.ending) flush()
        run.push(entry)
      }
    }
    flush()
    return results
  }
}
