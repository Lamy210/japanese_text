import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/list-count-mismatch'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/list-count-mismatch', () => {
  test('件数表明より項目が少ない場合を報告する', () => {
    const text = '以下の3点を確認してください。\n- A\n- B'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('以下の3点')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('項目は2件です')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('件数と項目数が一致すれば報告しない', () => {
    expect(run('以下の3点を確認してください。\n- A\n- B\n- C')).toEqual([])
  })

  test('項目が表明より多い場合も報告する', () => {
    const diagnostics = run('以下の2項目です。\n1. A\n2. B\n3. C')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('項目は3件です')
  })

  test('「次の3点」の形も検出する', () => {
    expect(run('次の3点を確認します。\n・A\n・B')).toHaveLength(1)
  })

  test('漢数字の件数表明も検出する', () => {
    const text = '以下の三点を確認してください。\n- A\n- B'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('以下の三点')
    expect(diagnostics[0]!.message).toContain('項目は2件です')
  })

  test('漢数字で件数が一致すれば報告しない', () => {
    expect(run('次の二項目です。\n1. A\n2. B')).toEqual([])
  })

  test('「十」を含む漢数字も数値化する', () => {
    const diagnostics = run('以下の十点です。\n- A\n- B')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('項目は2件です')
  })

  test('百以上の漢数字は点数表現と紛らわしいため対象外', () => {
    expect(run('以下の百点満点で評価します。\n- A\n- B')).toEqual([])
  })

  test('表明とリストの間に空行があっても数える', () => {
    expect(run('以下の2点です。\n\n- A\n- B\n- C')).toHaveLength(1)
  })

  test('リストが続かない場合は報告しない', () => {
    expect(run('以下の3点について説明します。')).toEqual([])
  })

  test('コードブロック内の項目は数えない', () => {
    expect(run('以下の2点です。\n```\n- A\n- B\n```')).toEqual([])
  })

  test('リストが途切れた後に続きがある可能性がある場合は報告しない', () => {
    expect(run('以下の3点です。\n- A\n補足です。\n- B\n- C')).toEqual([])
  })

  test('リストの後に見出しが来る場合は報告する', () => {
    expect(run('以下の2点です。\n- A\n# 見出し')).toHaveLength(1)
  })

  test('複数の表明を位置順に報告する', () => {
    const text = '以下の2点です。\n- A\n\n次の3点です。\n- B\n- C'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.message).toContain('項目は1件です')
    expect(diagnostics[1]!.message).toContain('項目は2件です')
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('サロゲートペアがあってもUTF-16オフセットがずれない', () => {
    const text = '🚀以下の2点です。\n- A'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(text.indexOf('以下の2点'))
    expect(d.end).toBe(d.start + '以下の2点'.length)
  })

  test('インラインコード内の表明は対象外', () => {
    expect(run('`以下の3点です。`\n- A')).toEqual([])
  })

  test.each(['general', 'technical', 'strict'] as const)(
    'プリセット %s で有効',
    (name) => {
      expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'warning' })
    }
  )

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
