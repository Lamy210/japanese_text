import { describe, expect, test } from 'vitest'
import { fixCandidates } from '../../src/core/diagnostic-fixes'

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
