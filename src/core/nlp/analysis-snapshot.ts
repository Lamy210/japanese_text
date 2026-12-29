/**
 * AnalysisSnapshot — 共有解析結果キャッシュ
 *
 * 形態素解析を一度だけ実行し、複数のNLP Providerが同じ tokens を再利用する。
 * regions は Worker client が返さないため Phase 1 では保持しない（空配列を正と誤認させない）。
 */

import type { DocumentType } from '../types'
import type { MorphToken } from './types'

export interface AnalysisSnapshot {
  readonly revision: number
  readonly documentType: DocumentType
  /** トークナイザ入力のUTF-16長。revision一致でも長さが違えば再利用しない (fail-closed)。 */
  readonly sourceUtf16Length: number
  readonly tokens: readonly MorphToken[]
}

export function createAnalysisSnapshot(
  revision: number,
  documentType: DocumentType,
  sourceUtf16Length: number,
  tokens: readonly MorphToken[]
): AnalysisSnapshot {
  return { revision, documentType, sourceUtf16Length, tokens }
}

/**
 * 再利用可否。revision・文書種別・入力長がすべて一致するときだけ true。
 * providerId / dictionarySha256 が可変になったら、このキーに追加すること。
 */
export function canReuseAnalysisSnapshot(
  snapshot: AnalysisSnapshot | null,
  revision: number,
  documentType: DocumentType,
  sourceUtf16Length: number
): snapshot is AnalysisSnapshot {
  return snapshot !== null &&
    snapshot.revision === revision &&
    snapshot.documentType === documentType &&
    snapshot.sourceUtf16Length === sourceUtf16Length
}
