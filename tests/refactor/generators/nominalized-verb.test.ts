import { describe, it, expect } from 'vitest'
import { generateNominalizedVerbCandidates } from '../../../src/core/refactor/generators/nominalized-verb'

function ctx(text: string) {
  return {
    maskedText: text,
    text,
    ruleId: 'wording/nominalized-action'
  }
}

describe('generateNominalizedVerbCandidates', () => {
  it('「確認を実施する」→「確認する」の候補を生成する', () => {
    const results = generateNominalizedVerbCandidates(ctx('確認を実施する'))
    expect(results.length).toBe(1)
    expect(results[0]!.replacement).toBe('確認する')
    expect(results[0]!.intent).toBe('shorter')
  })

  it('「調査を行いました」→「調査しました」', () => {
    const results = generateNominalizedVerbCandidates(ctx('調査を行いました'))
    expect(results.length).toBe(1)
    expect(results[0]!.replacement).toBe('調査しました')
  })

  it('「情報の確認を実施する」は二重目的語のため生成しない', () => {
    const results = generateNominalizedVerbCandidates(ctx('情報の確認を実施する'))
    expect(results.length).toBe(0)
  })

  it('「確認を実施したい」は活用途中のため生成しない', () => {
    const results = generateNominalizedVerbCandidates(ctx('確認を実施したい'))
    expect(results.length).toBe(0)
  })

  it('引用内「「確認を実施する」」は除外する', () => {
    const results = generateNominalizedVerbCandidates(ctx('「確認を実施する」と書いた'))
    expect(results.length).toBe(0)
  })

  it('終端形のみマッチする（連用形は除外）', () => {
    const text = '確認を実施し、検討を行う'
    const results = generateNominalizedVerbCandidates(ctx(text))
    // 「実施し」は連用形のため除外、「行う」のみマッチ
    expect(results.length).toBe(1)
    expect(results[0]!.replacement).toBe('検討する')
  })

  it('UTF-16 オフセットが正しい', () => {
    const text = '確認を実施する'
    const results = generateNominalizedVerbCandidates(ctx(text))
    expect(results[0]!.start).toBe(0)
    expect(results[0]!.end).toBe(text.length)
    expect(results[0]!.original).toBe(text)
  })
})
