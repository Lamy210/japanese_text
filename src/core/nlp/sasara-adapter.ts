/**
 * Lindera MorphToken → sasara KuromojiToken adapter (PoC).
 *
 * sasara は kuromojin の Token 型（IPADIC 品詞体系）を期待する。
 * japanese_text は Lindera WASM + IPADIC を使用しているため、
 * MorphToken.originalFeatures から生の IPADIC 品詞情報を復元して
 * KuromojiToken 互換オブジェクトに変換する。
 *
 * このモジュールは PoC（実現可能性検証）であり、本番統合時は
 * NLP Worker 内での遅延ロードや辞書共有戦略を検討すること。
 */
import type { MorphToken } from './types'

/** kuromojin が re-export する Token 型（sasara の入力要件） */
export interface KuromojiToken {
  readonly word_id: number
  readonly word_type: 'KNOWN' | 'UNKNOWN'
  readonly surface_form: string
  readonly pos: string
  readonly pos_detail_1: string
  readonly pos_detail_2: string
  readonly pos_detail_3: string
  readonly conjugated_type: string
  readonly conjugated_form: string
  readonly basic_form: string
  readonly reading: string
  readonly pronunciation: string
  readonly word_position: number
}

/**
 * 単一の MorphToken を KuromojiToken に変換する。
 *
 * originalFeatures は lindera-adapter.ts で
 * `Object.freeze([...details])` として格納された IPADIC 素性配列:
 *   [0] = 品詞, [1] = 細分類1, [2] = 細分類2, [3] = 細分類3,
 *   [4] = 活用型, [5] = 活用形, [6] = 原形, [7] = 読み, [8] = 発音
 */
export function morphToKuromoji(token: MorphToken): KuromojiToken {
  const f = token.originalFeatures
  return {
    word_id: 0,
    word_type: token.isUnknown ? 'UNKNOWN' : 'KNOWN',
    surface_form: token.surface,
    pos: f[0] ?? '*',
    pos_detail_1: f[1] ?? '*',
    pos_detail_2: f[2] ?? '*',
    pos_detail_3: f[3] ?? '*',
    conjugated_type: token.conjugationType ?? '*',
    conjugated_form: token.conjugationForm ?? '*',
    basic_form: token.lemma ?? '*',
    reading: token.reading ?? '*',
    pronunciation: f[8] ?? '*',
    // kuromoji の word_position は 1-origin の文字位置
    word_position: token.startUtf16 + 1
  }
}

/**
 * 同一文に属する MorphToken 配列を KuromojiToken 配列に変換する。
 * sentenceId でフィルタリングし、出現順を保つ。
 */
export function morphTokensToKuromoji(
  tokens: readonly MorphToken[],
  sentenceId: string
): KuromojiToken[] {
  const result: KuromojiToken[] = []
  for (const t of tokens) {
    if (t.sentenceId === sentenceId) {
      result.push(morphToKuromoji(t))
    }
  }
  return result
}
