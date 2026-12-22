/**
 * Simple PPDB Provider — 平易な言い換え候補をDiagnosticとして生成する。
 *
 * simple-ppdb.json のエントリをLindera形態素解析結果と照合し、
 * 固有名詞を除く名詞・動詞・形容詞に対して言い換え候補を提示する。
 * ブラウザ完結・LLM不使用。fixKind は必ず 'suggestion'（Safe Fixには絶対にならない）。
 */

import type { MorphToken } from './types'
import type { RawDiagnostic } from '../types'

/** PPDBエントリ（ビルド済みJSON v2形式） */
export interface PpdbAggregatedEntry {
  readonly source: string
  readonly targets: readonly string[]
  readonly prob: number
}

/** ビルド済みJSONのv2スキーマ */
export interface PpdbDataV2 {
  readonly entries: readonly PpdbAggregatedEntry[]
}

/** Provider内部で使用する展開済みエントリ */
export interface PpdbEntry {
  readonly source: string
  readonly target: string
  readonly prob: number
}

/** ルールID */
export const SIMPLE_PPDB_RULE_ID = 'wording/simple-ppdb'

/**
 * id付きのRawDiagnostic。
 * RawDiagnostic自体はidを持たないため、Provider側で決定論的IDを付与して返す。
 * Engine.normalizeDiagnostics を通す場合も同じ ruleId + start + end でIDが組まれる。
 */
export interface ParaphraseDiagnostic extends RawDiagnostic {
  readonly id: string
}

/**
 * PPDB辞書をMapに構築する（v2スキーマ対応）。
 * `{ source, targets[], prob }` 形式を読み込み、
 * targets[0] を primary、targets.slice(1) を alternatives として展開する。
 * key: source語, value: そのsourceに対する候補リスト (prob降順)
 */
export function buildSimplePpdbDictionary(
  data: PpdbDataV2
): Map<string, readonly PpdbEntry[]> {
  const map = new Map<string, PpdbEntry[]>()
  for (const agg of data.entries) {
    const entries: PpdbEntry[] = agg.targets.map((target) => ({
      source: agg.source,
      target,
      prob: agg.prob
    }))
    map.set(agg.source, entries)
  }
  return map
}

// 遅延初期化: JSON (約575KB) を起動時bundleへ含めないため dynamic import する。
// NLP解析が完了したときだけ辞書が必要になる (ライセンス同意 + 形態素解析後)。
let _dictionary: Map<string, readonly PpdbEntry[]> | null = null
let _loading: Promise<Map<string, readonly PpdbEntry[]> | null> | null = null

/** ロード済みのPPDB辞書。未ロードなら null */
export function getSimplePpdbDictionary(): Map<string, readonly PpdbEntry[]> | null {
  return _dictionary
}

/**
 * PPDB辞書を必要時にロードする。取得に失敗した場合は null を返し、
 * 次回呼び出しで再試行する (オフラインでも他の診断は継続する)。
 */
export async function ensureSimplePpdbDictionary(): Promise<Map<string, readonly PpdbEntry[]> | null> {
  if (_dictionary !== null) return _dictionary
  if (_loading === null) {
    _loading = import('../../assets/simple-ppdb.json')
      .then((module) => {
        _dictionary = buildSimplePpdbDictionary(module.default as unknown as PpdbDataV2)
        return _dictionary
      })
      .catch(() => null)
      .finally(() => {
        _loading = null
      })
  }
  return _loading
}

/**
 * トークンが固有名詞かどうかを判定する。
 * posDetails[0] に '固有名詞' が含まれる場合は true。
 */
function isProperNoun(token: MorphToken): boolean {
  return token.posDetails[0]?.includes('固有名詞') ?? false
}

/**
 * トークンのマッチング用キーを取得する。
 * 名詞はsurfaceベース（固有名詞は除外）、動詞・形容詞は活用形の違いを考慮してlemmaベース。
 */
function getMatchKey(token: MorphToken): string | null {
  if (token.pos === 'noun') {
    if (isProperNoun(token)) return null
    return token.surface
  }
  if (token.pos === 'verb' || token.pos === 'adjective') {
    return token.lemma ?? token.surface
  }
  return null
}

/**
 * Diagnostic.id を決定論的に生成する。
 * ruleId + start + end + index（同一span内の出現序数）で一意性を保証。
 */
function makeDiagnosticId(start: number, end: number, index: number): string {
  return `${SIMPLE_PPDB_RULE_ID}@${start}-${end}-${index}`
}

/**
 * Linderaトークン列を走査し、PPDB辞書と一致するトークンがあれば
 * 言い換え候補をid付きRawDiagnosticとして返す。
 *
 * 同一sourceに複数候補がある場合は1件のDiagnosticに集約し、
 * prob最大の候補をreplacement、残りをalternativesに入れる。
 */
export function findParaphraseCandidates(
  tokens: readonly MorphToken[]
): ParaphraseDiagnostic[] {
  // 辞書未ロード (dynamic import 失敗・未完了) の場合は何も出さない
  const dictionary = getSimplePpdbDictionary()
  if (dictionary === null) return []
  const results: ParaphraseDiagnostic[] = []
  // 同一spanの重複チェック用 (spanKey → そのspanで既に生成した件数)
  const seenSpans = new Map<string, number>()

  for (const token of tokens) {
    const matchKey = getMatchKey(token)
    if (matchKey === null) continue

    const candidates = dictionary.get(matchKey)
    if (candidates === undefined || candidates.length === 0) continue

    const spanKey = `${token.startUtf16}:${token.endUtf16}`
    const occurrence = seenSpans.get(spanKey) ?? 0
    if (occurrence > 0) continue
    seenSpans.set(spanKey, occurrence + 1)

    // prob最大の候補をreplacement、残りをalternativesにする
    const primary = candidates[0]!
    const alternativeTargets = candidates.length > 1
      ? candidates.slice(1).map(c => c.target)
      : undefined

    results.push({
      id: makeDiagnosticId(token.startUtf16, token.endUtf16, occurrence),
      start: token.startUtf16,
      end: token.endUtf16,
      message: `「${token.surface}」は「${primary.target}」と言い換えられる場合があります。`,
      severity: 'info',
      fixKind: 'suggestion',
      replacement: primary.target,
      alternatives: alternativeTargets
    })
  }

  return results.sort((a, b) => a.start - b.start || a.end - b.end)
}
