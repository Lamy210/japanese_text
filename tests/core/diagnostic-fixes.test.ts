import { describe, expect, test } from 'vitest'
import { fixCandidates, planSafeFixes } from '../../src/core/diagnostic-fixes'

describe('fixCandidates', () => {
  test('候補がなければ空配列', () => {
    expect(fixCandidates({})).toEqual([])
    expect(fixCandidates({ alternatives: [] })).toEqual([])
  })

  test('replacement のみの場合はそれを返す', () => {
    expect(fixCandidates({ replacement: '修正' })).toEqual(['修正'])
  })

  test('alternatives のみの場合も列挙する', () => {
    expect(fixCandidates({ alternatives: ['A', 'B'] })).toEqual(['A', 'B'])
  })

  test('replacement を先頭に alternatives を続ける', () => {
    expect(fixCandidates({ replacement: '第一', alternatives: ['第二', '第三'] }))
      .toEqual(['第一', '第二', '第三'])
  })

  test('alternatives に第一候補が重複していても一度だけ返す', () => {
    expect(fixCandidates({ replacement: '第一', alternatives: ['第一', '第二'] }))
      .toEqual(['第一', '第二'])
  })
})

describe('planSafeFixes', () => {
  test('Safe Fix 以外や replacement なしは対象外', () => {
    expect(planSafeFixes([
      { start: 0, end: 2, fixKind: 'safe', replacement: 'A' },
      { start: 3, end: 5, fixKind: 'suggestion', replacement: 'B' },
      { start: 6, end: 8, fixKind: 'none' },
      { start: 9, end: 11, fixKind: 'safe' }
    ])).toEqual([{ start: 0, end: 2, replacement: 'A' }])
  })

  test('位置の昇順に並べる', () => {
    expect(planSafeFixes([
      { start: 8, end: 10, fixKind: 'safe', replacement: '後' },
      { start: 0, end: 2, fixKind: 'safe', replacement: '前' }
    ])).toEqual([
      { start: 0, end: 2, replacement: '前' },
      { start: 8, end: 10, replacement: '後' }
    ])
  })

  test('重なる修正は先勝ちで、接する範囲は両方残す', () => {
    expect(planSafeFixes([
      { start: 0, end: 5, fixKind: 'safe', replacement: 'A' },
      { start: 3, end: 8, fixKind: 'safe', replacement: 'B' },
      { start: 5, end: 9, fixKind: 'safe', replacement: 'C' }
    ])).toEqual([
      { start: 0, end: 5, replacement: 'A' },
      { start: 5, end: 9, replacement: 'C' }
    ])
  })

  test('同一範囲の重複は一度だけ', () => {
    expect(planSafeFixes([
      { start: 2, end: 4, fixKind: 'safe', replacement: 'X' },
      { start: 2, end: 4, fixKind: 'safe', replacement: 'X' }
    ])).toEqual([{ start: 2, end: 4, replacement: 'X' }])
  })

  test('不正な範囲は対象外', () => {
    expect(planSafeFixes([
      { start: -1, end: 2, fixKind: 'safe', replacement: 'A' },
      { start: 5, end: 3, fixKind: 'safe', replacement: 'B' }
    ])).toEqual([])
  })
})
