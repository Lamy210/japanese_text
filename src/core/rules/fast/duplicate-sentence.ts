/**
 * 文書内で同じ文がそっくり繰り返されている箇所を検出するルール。
 *
 * コピー＆ペーストの重複などに気づくための決定的ヒューリスティック。
 * 短い相づち（「了解です。」など）や、コード・URL を含む文は誤検出を避けるため対象外。
 * 意図的な繰り返し表現（強調・リフレイン）もあるため info とし、
 * 削除は suggestion としてのみ提示する（自動適用はしない）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'
import { splitSentences } from '../../text/segmenter'

/** 重複とみなす最小の文長（空白除外後） */
const MIN_LENGTH = 12

/** 見出し・リスト・引用・表の行で始まる文は構造として扱い対象外 */
const SKIP_LINE_START = /^[ \t]*(?:#{1,6}[ \t]|[-*+][ \t]|\d+[.)][ \t]|\||>)/

/**
 * 削除後に文脈が壊れる可能性がある接続詞・指示語。
 * 「本日」「次回」のような一般的な語頭を拾わないよう、単独の漢字一文字は含めない。
 */
const CONTEXTUAL_CONNECTOR = /^(?:また|さらに|そして|なお|ただし|しかし|したがって|ゆえに|つまり|すなわち|これ|それ|あれ|どれ|この|その|あの|どの|ここ|そこ|あそこ|こちら|そちら|あちら|上記|下記|前述|後述|上述|下述)/

/**
 * 重複キー比較用に文頭の接続詞を剥がす。
 * 「また、〜」のように接続詞付きで繰り返された文も同一文として扱うため。
 * 剥がした場合は削除候補にできない（接続詞だけが残る）ので fixKind を none にする。
 */
const LEADING_CONNECTOR = /^(?:また|さらに|そして|なお|ただし|しかし|したがって|ゆえに|つまり|すなわち)[、,]\s*/

/**
 * 類似文検出の Jaccard 閾値。
 * 文字 trigram は1文字の変更が3 gram に波及するため、
 * 研究 doc §3.5 の「60%」は意味リスク判定の目安として残しつつ、
 * 検出用には 0.5 を使う（15文字の文で2文字違い ≈ 0.53 を拾える水準）。
 */
const SIMILARITY_THRESHOLD = 0.5

/** 類似文を検索する隣接文のウィンドウサイズ（前後N文） */
const NEIGHBOR_WINDOW = 2

/** 文字 trigram を生成する */
function charTrigrams(text: string): Set<string> {
  const grams = new Set<string>()
  for (let i = 0; i <= text.length - 3; i++) {
    grams.add(text.slice(i, i + 3))
  }
  return grams
}

/** Jaccard 類似度を計算する */
function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1
  let intersection = 0
  for (const gram of a) {
    if (b.has(gram)) intersection++
  }
  const union = a.size + b.size - intersection
  return union === 0 ? 0 : intersection / union
}

function normalizeSentence(text: string): string {
  return text.trim().replace(/\s+/g, ' ')
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`
}

export const duplicateSentenceRule: CoreRule = {
  id: 'style/duplicate-sentence',
  category: 'style',
  tier: 'fast',
  description: '同じ文が文書内で繰り返されている箇所を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const firstSeen = new Map<string, number>()
    const sentences = splitSentences(ctx.maskedText)

    for (const span of sentences) {
      const masked = ctx.maskedText.slice(span.start, span.end)
      if (masked.includes('\uFFFF')) continue

      const original = ctx.text.slice(span.start, span.end)
      const trimmedStart = original.length - original.trimStart().length
      const trimmedEnd = original.trimEnd().length
      const body = original.slice(trimmedStart, trimmedEnd)
      if (body.length < MIN_LENGTH) continue

      // 行頭の構造マーカー（見出し・リスト等）が付いた文は対象外
      const bodyStart = span.start + trimmedStart
      const lineStart = ctx.text.lastIndexOf('\n', bodyStart - 1) + 1
      const nextNewline = ctx.maskedText.indexOf('\n', bodyStart)
      const line = ctx.maskedText.slice(lineStart, nextNewline === -1 ? undefined : nextNewline)
      if (SKIP_LINE_START.test(line)) continue

      const normalized = normalizeSentence(body)
      const strippedConnector = normalized.replace(LEADING_CONNECTOR, '')
      const hasLeadingConnector = strippedConnector !== normalized
      const key = strippedConnector
      if (key.length < MIN_LENGTH) continue

      const priorStart = firstSeen.get(key)
      if (priorStart === undefined) {
        firstSeen.set(key, span.start + trimmedStart)
        continue
      }

      // 前後の文に接続詞・指示語がある場合は削除で文脈が壊れるため診断のみに留める
      const currentIdx = sentences.findIndex(s => s.start === span.start)
      const hasContextualNeighbor = (() => {
        if (currentIdx < 0) return false
        const prev = currentIdx > 0 ? sentences[currentIdx - 1] : undefined
        const next = currentIdx < sentences.length - 1 ? sentences[currentIdx + 1] : undefined
        for (const neighbor of [prev, next]) {
          if (!neighbor) continue
          const nText = ctx.text.slice(neighbor.start, neighbor.end).trim()
          if (CONTEXTUAL_CONNECTOR.test(nText)) return true
        }
        return false
      })()

      results.push({
        start: span.start + trimmedStart,
        end: span.start + trimmedEnd,
        message: `同じ文が繰り返されています:「${truncate(key, 24)}」。不要な重複か確認してください。`,
        fixKind: hasContextualNeighbor || hasLeadingConnector ? 'none' : 'suggestion',
        replacement: hasContextualNeighbor || hasLeadingConnector ? undefined : ''
      })
    }

    // 類似文の検出（隣接文ウィンドウ内、完全一致を除く）
    const eligibleSentences: Array<{ idx: number; key: string; start: number; end: number }> = []
    for (let i = 0; i < sentences.length; i++) {
      const s = sentences[i]!
      const masked = ctx.maskedText.slice(s.start, s.end)
      if (masked.includes('\uFFFF')) continue
      const original = ctx.text.slice(s.start, s.end)
      const ts = original.length - original.trimStart().length
      const te = original.trimEnd().length
      const body = original.slice(ts, te)
      if (body.length < MIN_LENGTH) continue
      const normalized = normalizeSentence(body).replace(LEADING_CONNECTOR, '')
      if (normalized.length < MIN_LENGTH) continue
      // 行頭構造マーカーのチェック
      const bodyStart = s.start + ts
      const lineStart = ctx.text.lastIndexOf('\n', bodyStart - 1) + 1
      const nextNewline = ctx.maskedText.indexOf('\n', bodyStart)
      const line = ctx.maskedText.slice(lineStart, nextNewline === -1 ? undefined : nextNewline)
      if (SKIP_LINE_START.test(line)) continue
      eligibleSentences.push({ idx: i, key: normalized, start: s.start + ts, end: s.start + te })
    }

    const reportedSimilarPairs = new Set<string>()
    for (let i = 0; i < eligibleSentences.length; i++) {
      const a = eligibleSentences[i]!
      const trigramsA = charTrigrams(a.key)
      for (let j = i + 1; j < eligibleSentences.length && j <= i + NEIGHBOR_WINDOW; j++) {
        const b = eligibleSentences[j]!
        if (a.key === b.key) continue // 完全一致は上記ループで処理済み
        const pairKey = `${a.start}:${b.start}`
        if (reportedSimilarPairs.has(pairKey)) continue
        const trigramsB = charTrigrams(b.key)
        const similarity = jaccardSimilarity(trigramsA, trigramsB)
        if (similarity >= SIMILARITY_THRESHOLD) {
          reportedSimilarPairs.add(pairKey)
          const pct = Math.round(similarity * 100)
          results.push({
            start: b.start,
            end: b.end,
            message: `類似する文が近くにありました（${pct}%）:「${truncate(a.key, 20)}」。意図的な繰り返しでないか確認してください。`,
            fixKind: 'none'
          })
        }
      }
    }

    return results
  }
}
