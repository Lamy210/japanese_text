import { describe, expect, test } from 'vitest'
import { diffTexts, type DiffSegment } from '../../src/core/text/diff'

/** セグメント列から元テキストを復元する (差分の整合性検査) */
function reconstruct(segments: DiffSegment[]): { before: string; after: string } {
  let before = ''
  let after = ''
  for (const segment of segments) {
    if (segment.type !== 'insert') before += segment.text
    if (segment.type !== 'delete') after += segment.text
  }
  return { before, after }
}

describe('diffTexts', () => {
  test('同一テキストは1つの equal セグメントになる', () => {
    expect(diffTexts('同じ文章です。', '同じ文章です。')).toEqual([
      { type: 'equal', text: '同じ文章です。' }
    ])
    expect(diffTexts('', '')).toEqual([])
  })

  test('空文字列との比較は insert / delete になる', () => {
    expect(diffTexts('', '追加')).toEqual([{ type: 'insert', text: '追加' }])
    expect(diffTexts('削除', '')).toEqual([{ type: 'delete', text: '削除' }])
  })

  test('単純な置換を equal / delete / insert に分解する', () => {
    expect(diffTexts('abc', 'axc')).toEqual([
      { type: 'equal', text: 'a' },
      { type: 'delete', text: 'b' },
      { type: 'insert', text: 'x' },
      { type: 'equal', text: 'c' }
    ])
  })

  test('隣接する同一種別のセグメントを結合する', () => {
    const segments = diffTexts('ab', 'xy')
    expect(segments).toEqual([
      { type: 'delete', text: 'ab' },
      { type: 'insert', text: 'xy' }
    ])
  })

  test('日本語のリファクタリング例で前後テキストを復元できる', () => {
    const before = 'この機能は入力中の軽量な解析を担当します、また保存時には詳細な解析を実行します。'
    const after = 'この機能は入力中の軽量な解析を担当します。また保存時には詳細な解析を実行します。'
    const segments = diffTexts(before, after)
    expect(reconstruct(segments)).toEqual({ before, after })
    expect(segments.some((segment) => segment.type === 'delete')).toBe(true)
    expect(segments.some((segment) => segment.type === 'insert')).toBe(true)
  })

  test('サロゲートペアを途中で分割しない', () => {
    const segments = diffTexts('a🚀b', 'a✨b')
    expect(segments).toEqual([
      { type: 'equal', text: 'a' },
      { type: 'delete', text: '🚀' },
      { type: 'insert', text: '✨' },
      { type: 'equal', text: 'b' }
    ])
    for (const segment of segments) {
      expect(segment.text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u)
      expect(segment.text).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u)
    }
  })

  test('改行を含むテキストでも復元できる', () => {
    const before = '一行目\n二行目\n三行目'
    const after = '一行目\n二行目を修正\n三行目'
    const segments = diffTexts(before, after)
    expect(reconstruct(segments)).toEqual({ before, after })
  })

  test('LCSの上限を超える巨大な差分は全体置換にフォールバックする', () => {
    const before = 'あ'.repeat(700)
    const after = 'い'.repeat(700)
    const segments = diffTexts(before, after)
    expect(segments).toEqual([
      { type: 'delete', text: before },
      { type: 'insert', text: after }
    ])
  })

  test('同じ入力に対して決定的な結果を返す', () => {
    const before = '要件を整理し、優先度を決め、担当者を割り当てた。'
    const after = '要件を整理した。優先度を決めた。担当者を割り当てた。'
    expect(diffTexts(before, after)).toEqual(diffTexts(before, after))
  })
})
