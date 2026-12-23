/**
 * IPADIC 辞書アーカイブの共有スペック。
 *
 * ワーカー (OPFS からの読み込み) と設定画面のインポート (OPFS への書き込み) が
 * 同じ providerId / assetId / version / byteLength / sha256 を使うことを保証する。
 * 値がずれるとインストールしてもワーカーが見つけられない。
 */
import type { NlpArchiveSpec } from './archive-installer'
import { LINDERA_IPADIC_V620_CANDIDATE } from './ipadic-release-acceptance'

/** 公式 Lindera リリースの IPADIC アーカイブ仕様 */
export const IPADIC_ARCHIVE_SPEC: Readonly<NlpArchiveSpec> = Object.freeze({
  schemaVersion: 1 as const,
  providerId: 'lindera-ipadic' as const,
  assetId: 'lindera-ipadic',
  version: LINDERA_IPADIC_V620_CANDIDATE.releaseTag.slice(1),
  byteLength: LINDERA_IPADIC_V620_CANDIDATE.byteLength,
  sha256: LINDERA_IPADIC_V620_CANDIDATE.sha256,
  licenseId: 'IPADIC',
  licenseReview: 'approved' as const
})
