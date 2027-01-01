import { describe, expect, test } from 'vitest'
import { SimpleSyntaxProvider } from '../../src/core/syntax/simple-syntax-provider'

describe('SimpleSyntaxProvider', () => {
  const provider = new SimpleSyntaxProvider()

  test('isAvailable returns true by default', () => {
    expect(provider.isAvailable()).toBe(true)
  })

  test('id is "simple"', () => {
    expect(provider.id).toBe('simple')
  })

  test('returns null for empty text', () => {
    expect(provider.analyze('', 0, 0)).toBeNull()
    expect(provider.analyze('   ', 0, 3)).toBeNull()
  })

  test('extracts clauses split by commas', () => {
    const view = provider.analyze('太郎は本を読み、花子は音楽を聴く。', 0, 16)
    expect(view).not.toBeNull()
    expect(view!.clauses.length).toBeGreaterThanOrEqual(2)
    expect(view!.clauses[0].text).toContain('太郎は本を読み')
    expect(view!.providerId).toBe('simple')
  })

  test('does not split inside brackets', () => {
    const view = provider.analyze('これは（A、Bを含む）テストです。', 0, 17)
    expect(view).not.toBeNull()
    // 括弧内の読点では分割されないため、節数は少なくなる
    const hasBracketContent = view!.clauses.some(c => c.text.includes('A、Bを含む'))
    expect(hasBracketContent).toBe(true)
  })

  test('extracts conditional expressions', () => {
    const view = provider.analyze('もし雨が降れば、イベントは中止です。', 0, 18)
    expect(view).not.toBeNull()
    expect(view!.conditions.length).toBeGreaterThanOrEqual(1)
    expect(view!.conditions[0].kind).toBe('if')
  })

  test('extracts subject candidates from は/が markers', () => {
    const view = provider.analyze('太郎は学校に行った。', 0, 10)
    expect(view).not.toBeNull()
    expect(view!.subjectCandidates.length).toBeGreaterThanOrEqual(1)
    expect(view!.subjectCandidates[0].text).toBe('太郎')
    expect(view!.subjectCandidates[0].confidence).toBe(0.5)
  })

  test('subject candidate requires at least 2 characters', () => {
    const view = provider.analyze('Aはテストです。', 0, 8)
    expect(view).not.toBeNull()
    // 1文字の名詞は除外される
    expect(view!.subjectCandidates.length).toBe(0)
  })

  test('offsets are relative to sentenceStart', () => {
    const baseOffset = 100
    const view = provider.analyze('太郎は本を読む。', baseOffset, baseOffset + 8)
    expect(view).not.toBeNull()
    expect(view!.sentenceStart).toBe(baseOffset)
    if (view!.subjectCandidates.length > 0) {
      expect(view!.subjectCandidates[0].start).toBeGreaterThanOrEqual(baseOffset)
    }
  })

  test('classifies subordinate clauses starting with discourse starters', () => {
    const view = provider.analyze('しかし、問題は解決していない。', 0, 15)
    expect(view).not.toBeNull()
    const subClause = view!.clauses.find(c => c.text.startsWith('しかし'))
    expect(subClause?.type).toBe('subordinate')
  })

  test('multiple conditions are sorted by position', () => {
    const view = provider.analyze('雨が降ったので、風が強いため、外出をやめた。', 0, 23)
    expect(view).not.toBeNull()
    expect(view!.conditions.length).toBeGreaterThanOrEqual(2)
    // ソート順: start 昇順、同一 start なら end 昇順
    for (let i = 1; i < view!.conditions.length; i++) {
      const prev = view!.conditions[i - 1]
      const curr = view!.conditions[i]
      const isOrdered = curr.start > prev.start || (curr.start === prev.start && curr.end >= prev.end)
      expect(isOrdered, `conditions[${i}] (${curr.start}:${curr.end}) should be after conditions[${i-1}] (${prev.start}:${prev.end})`).toBe(true)
    }
  })
})
