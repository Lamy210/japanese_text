/**
 * ルールID → 候補テキストの意図ラベルのマッピングを提供するレジストリ。
 *
 * 各ルールは fixCandidates() が返す文字列配列と同じ順序で
 * RefactorIntent を提供する Map を登録できる。
 * UI 側の AlternativePicker がこのマップを rankRewriteCandidates に渡し、
 * 候補ごとの意図タグを表示する。
 */
import type { RefactorIntent } from './types'

/** ルールが intent マップを提供するためのインターフェース */
export interface IntentProvider {
  /** ルールID */
  readonly ruleId: string
  /**
   * 原文と候補リストから intent マップを生成する。
   * キーは候補テキスト、値は意図ラベル。
   */
  getIntentMap(original: string, candidates: readonly string[]): ReadonlyMap<string, RefactorIntent>
}

const providers = new Map<string, IntentProvider>()

/** intent プロバイダを登録する */
export function registerIntentProvider(provider: IntentProvider): void {
  providers.set(provider.ruleId, provider)
}

/** ルールIDに対応する intent マップを取得する。未登録なら undefined */
export function getIntentMapForRule(
  ruleId: string,
  original: string,
  candidates: readonly string[]
): ReadonlyMap<string, RefactorIntent> | undefined {
  return providers.get(ruleId)?.getIntentMap(original, candidates)
}

// --- 組み込みプロバイダの登録 ---

/** nominalized-action: 名詞化動詞の簡潔化候補は常に 'shorter' */
registerIntentProvider({
  ruleId: 'wording/nominalized-action',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'shorter')
    return map
  }
})

/** simple-ppdb: 語彙言い換えは 'meaning-preserving' */
registerIntentProvider({
  ruleId: 'wording/simple-ppdb',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'meaning-preserving')
    return map
  }
})

/** enumeration-list: 箇条書き化は 'visual' */
registerIntentProvider({
  ruleId: 'style/enumeration-list',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'visual')
    return map
  }
})

/** sentence-split: 文分割は 'logical' */
registerIntentProvider({
  ruleId: 'style/sentence-split',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'logical')
    return map
  }
})

/** redundancy: 冗長短縮は 'shorter' */
registerIntentProvider({
  ruleId: 'wording/redundancy',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'shorter')
    return map
  }
})

/** weak-specification: 曖昧な仕様の具体化テンプレートは 'plainer' */
registerIntentProvider({
  ruleId: 'style/weak-specification',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'plainer')
    return map
  }
})

/** unclear-requirement: 不明確な要件の具体化テンプレートは 'plainer' */
registerIntentProvider({
  ruleId: 'style/unclear-requirement',
  getIntentMap(_original: string, candidates: readonly string[]) {
    const map = new Map<string, RefactorIntent>()
    for (const c of candidates) map.set(c, 'plainer')
    return map
  }
})
