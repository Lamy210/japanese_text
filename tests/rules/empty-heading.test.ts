import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'markdown/empty-heading'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('markdown/empty-heading', () => {
  test('見出し名がない行を報告する', () => {
    const text = '本文です。\n##   \n次の段落です。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('##')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('見出しにテキストがありません')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('# だけの行も報告する', () => {
    expect(run('#\n')).toHaveLength(1)
  })

  test.each(['# 見出し', '## 見出し ##'])('テキストのある見出し %s は報告しない', (heading) => {
    expect(run(`${heading}\n本文`)).toEqual([])
  })

  test('#見出しのように空白がない行は見出しとして扱わない', () => {
    expect(run('#見出し\n')).toEqual([])
  })

  test('コードフェンス内の行は対象外', () => {
    expect(run('```\n#\n```\n')).toEqual([])
  })

  test('4スペースインデントは見出しではない', () => {
    expect(run('    #\n')).toEqual([])
  })

  test('複数ある場合は位置順に報告する', () => {
    const diagnostics = run('#\n本文\n##\n')
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('サロゲートペアがあってもオフセットがずれない', () => {
    const text = '🚀\n##\n'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('##'))
  })

  test.each(['general', 'technical', 'strict'] as const)('プリセット %s で有効', (name) => {
    expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
  })

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
