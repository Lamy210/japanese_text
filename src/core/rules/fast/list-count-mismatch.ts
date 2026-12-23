/**
 * 「以下の3点」のような件数表明と、実際の箇条書きの項目数の不一致を検出するルール。
 *
 * 数えられるのは直後にある箇条書きだけであり、本文中の列挙は対象外。
 * 漢数字の表明（以下の三点）は OSS の japanese-numerals-to-number で数値化するが、
 * 百以上の漢数字は「百点」のような点数表現と紛らわしいため対象外。
 * 件数がずれていても、どちらが正しいか（項目を足すのか表明を直すのか）は
 * 機械的に決められないため、自動修正はせず確認候補のみを出す。
 * マスク済みテキストを参照するためコードブロック内の項目は数えない。
 */
import toNumber from 'japanese-numerals-to-number'
import type { CoreRule, RawDiagnostic } from '../../types'

/** 「以下の3点」「次の2項目」「以下の三点」のような件数表明（算用数字と一〜十の漢数字） */
const CLAIM = /(?:以下|次)の?(\d{1,3}|[一二三四五六七八九十]{1,3})\s*(?:点|項目|個)/

/** 箇条書きの項目行（記号・番号は空白必須、中黒などの和文記号は空白不要） */
const ITEM = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+|[・●○◆])/

/** リストが途切れた後、続きの項目を探す行数 */
const RESUME_SCAN_LINES = 10

function isListItem(line: string): boolean {
  return ITEM.test(line)
}

/** 表明された件数を数値にする（算用数字はそのまま、漢数字は OSS で変換） */
function parseStatedCount(raw: string): number {
  return /^\d+$/.test(raw) ? Number(raw) : toNumber(raw)
}

export const listCountMismatchRule: CoreRule = {
  id: 'style/list-count-mismatch',
  category: 'style',
  tier: 'fast',
  description: '「以下の3点」などの件数表明と箇条書きの実際の項目数が一致しない箇所を検出します',
  defaultSeverity: 'warning',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    for (let i = 0; i < ctx.lines.length; i++) {
      const line = ctx.lines[i]!
      if (ctx.maskedText[ctx.lineStarts[i]!] === '\uFFFF') continue
      const claim = CLAIM.exec(line)
      if (claim === null) continue
      const claimed = parseStatedCount(claim[1]!)

      // 直後の空行を飛ばして、箇条書きが始まるか確認する
      let j = i + 1
      while (j < ctx.lines.length && ctx.lines[j]!.trim() === '') j++
      if (j >= ctx.lines.length || !isListItem(ctx.lines[j]!)) continue

      // 連続する項目を数える（項目間の空行は許容）
      let count = 0
      while (j < ctx.lines.length) {
        const current = ctx.lines[j]!
        if (ctx.maskedText[ctx.lineStarts[j]!] === '\uFFFF') break
        if (isListItem(current)) {
          count++
          j++
          continue
        }
        if (current.trim() === '') {
          j++
          continue
        }
        break
      }

      // リストが途切れた直後に続きがあり得る場合は、数え落としの恐れがあるため報告しない
      const breaker = j < ctx.lines.length ? ctx.lines[j]! : ''
      if (
        breaker.trim() !== '' &&
        !CLAIM.test(breaker) &&
        !/^\s*#/.test(breaker)
      ) {
        let resumed = false
        for (let k = j + 1; k < ctx.lines.length && k <= j + RESUME_SCAN_LINES; k++) {
          const candidate = ctx.lines[k]!
          // 見出しか新しい件数表明が来たら、前のリストは終わっている
          if (/^\s*#/.test(candidate) || CLAIM.test(candidate)) break
          if (isListItem(candidate)) {
            resumed = true
            break
          }
        }
        if (resumed) continue
      }

      if (count === claimed) continue
      const start = ctx.lineStarts[i]! + claim.index
      results.push({
        start,
        end: start + claim[0].length,
        message: `「${claim[0]}」とありますが、項目は${count}件です。`,
        fixKind: 'none',
      })
    }
    return results
  },
}
