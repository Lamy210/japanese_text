import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'

const id = 'style/unresolved-reference'
const run = (text: string) => runSingleRule(id, text, testConfig())

describe('style/unresolved-reference', () => {
  test('文書の先頭の「上記の」を報告する', () => {
    const text = '上記のとおり対応しました。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe('上記の')
    expect(d.ruleId).toBe(id)
    expect(d.message).toContain('参照先が見つかりません')
    expect(d.fixKind).toBe('none')
    expect(d.replacement).toBeUndefined()
  })

  test('前にも後にも内容がない場合は両方報告する', () => {
    const text = '上記の内容は以下のとおりです。'
    const diagnostics = run(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
    expect(diagnostics[0]!.message).toContain('前に説明')
    expect(diagnostics[1]!.message).toContain('後に内容')
  })

  test('前に内容があれば「上記の」は報告しない', () => {
    expect(run('前提: 昨日の会議は延期になりました。\n\n上記の件、対応しました。')).toEqual([])
  })

  test('見出しだけが前にある場合は報告する', () => {
    expect(run('# 見出し\n\n上記の件を確認してください。')).toHaveLength(1)
  })

  test('後に内容があれば「以下の」は報告しない', () => {
    expect(run('以下の点を確認してください。\n\n- A\n- B')).toEqual([])
  })

  test('文書の末尾の「以下の」を報告する', () => {
    const diagnostics = run('作業が完了しました。\n\n対応は以下のとおりです。')
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.message).toContain('後に内容')
  })

  test('「以上」は対象外', () => {
    expect(run('以上の内容で問題ありません。')).toEqual([])
  })

  test('インラインコード内は対象外', () => {
    expect(run('`上記の` は例です。')).toEqual([])
  })

  test('サロゲートペアがあってもUTF-16オフセットがずれない', () => {
    const text = '🚀上記の件を確認してください。'
    const [d] = run(text)
    expect(d!.start).toBe(text.indexOf('上記'))
  })

  test.each(['general', 'technical', 'strict'] as const)(
    'プリセット %s で有効',
    (name) => {
      expect(getPreset(name)?.rules[id]).toMatchObject({ enabled: true, severity: 'info' })
    }
  )

  test('minimal プリセットには含まれない', () => {
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })
})
