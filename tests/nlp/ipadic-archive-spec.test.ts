import { describe, expect, test } from 'vitest'
import { IPADIC_ARCHIVE_SPEC } from '../../src/core/nlp/ipadic-archive-spec'
import { LINDERA_IPADIC_V742_CANDIDATE } from '../../src/core/nlp/ipadic-release-acceptance'

describe('IPADIC_ARCHIVE_SPEC', () => {
  test('ピン止めされたリリースと同じ version/byteLength/sha256 を持つ', () => {
    expect(IPADIC_ARCHIVE_SPEC.version).toBe('7.4.2')
    expect(IPADIC_ARCHIVE_SPEC.version).toBe(LINDERA_IPADIC_V742_CANDIDATE.releaseTag.slice(1))
    expect(IPADIC_ARCHIVE_SPEC.byteLength).toBe(LINDERA_IPADIC_V742_CANDIDATE.byteLength)
    expect(IPADIC_ARCHIVE_SPEC.sha256).toBe(LINDERA_IPADIC_V742_CANDIDATE.sha256)
  })

  test('ワーカーとインポートUIが共有する固定メタデータを持つ', () => {
    expect(IPADIC_ARCHIVE_SPEC).toMatchObject({
      schemaVersion: 1,
      providerId: 'lindera-ipadic',
      assetId: 'lindera-ipadic',
      licenseId: 'IPADIC',
      licenseReview: 'approved'
    })
  })

  test('凍結されている', () => {
    expect(Object.isFrozen(IPADIC_ARCHIVE_SPEC)).toBe(true)
  })
})
