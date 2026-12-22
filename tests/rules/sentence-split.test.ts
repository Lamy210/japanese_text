import { describe, expect, test } from 'vitest'
import { sentenceSplitRule } from '../../src/core/rules/fast/sentence-split'
import { buildRuleContext } from '../../src/core/engine/engine'
import { MAX_ALTERNATIVE_LENGTH } from '../../src/core/config/schema'
import type { RawDiagnostic } from '../../src/core/types'

function run(text: string, minLength?: number): RawDiagnostic[] {
  return sentenceSplitRule.run(buildRuleContext(text), {
    enabled: true,
    severity: 'info',
    ...(minLength === undefined ? {} : { options: { minLength } })
  })
}

/** 指定位置の読点を句点へ置換した期待値 */
function expectedSplit(text: string, comma: number): string {
  return `${text.slice(0, comma)}。${text.slice(comma + 1)}`
}

describe('style/sentence-split: 長い文の分割候補', () => {
  test('接続表現の直前を最優先の分割候補にする', () => {
    const text = 'この機能は入力中の軽量な解析を担当します、また保存時には詳細な解析を実行します。'
    const diagnostics = run(text, 20)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(0)
    expect(d.end).toBe(text.length)
    expect(d.fixKind).toBe('suggestion')
    expect(d.replacement).toBe(expectedSplit(text, text.indexOf('、')))
    // 単一候補の場合 alternatives は持たない (規約: alternatives は第一候補を除く)
    expect(d.alternatives).toBeUndefined()
    expect(d.message.length).toBeGreaterThan(10)
  })

  test('文末表現の後なら接続表現がなくても分割する', () => {
    const text = '彼は長い資料を読み終えました、次はその内容を要約する番です。'
    const diagnostics = run(text, 20)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]?.replacement).toBe(expectedSplit(text, text.indexOf('、')))
  })

  test('連用中止形 (し・であり・たり等) の直後では分割しない', () => {
    const inputs = [
      '調査チームは仕様を確認し、実装チームはテストを追加した。',
      'この設計は拡張性があり、保守性も高い。',
      '候補を比較して、最終案を選んだ。',
      '入力を受け取り、正規化した。'
    ]
    for (const text of inputs) {
      expect(run(text, 20)).toEqual([])
    }
  })

  test('助詞や形式名詞で始まる後続節では分割しない', () => {
    const inputs = [
      '前の節は十分に長い文です、を後ろの節が受けます。',
      '前の節は十分に長い文です、ことが後ろに続きます。',
      '前の節は十分に長い文です、のが問題です。',
      '前の節は十分に長い文です、ので続けます。'
    ]
    for (const text of inputs) {
      expect(run(text, 20)).toEqual([])
    }
  })

  test('括弧・引用符の内側の読点は対象外', () => {
    expect(run('補足（第一項、第二項、第三項）を含む長い説明文がここにあります。', 20)).toEqual([])
    expect(run('彼は「これは、長い、引用文です」と述べました。', 20)).toEqual([])
  })

  test('マスクされたコード領域内の読点は対象外', () => {
    expect(run('`const a = 1、const b = 2` というコードは分割対象ではありません。', 20)).toEqual([])
  })

  test('見出し行と引用ブロックは対象外', () => {
    expect(run('# これは長い見出しです、分割してはいけません、さらに長い見出しです', 20)).toEqual([])
    expect(run('> これは長い引用です、分割してはいけません、さらに長い引用です', 20)).toEqual([])
  })

  test('複数候補は接続表現付きを先頭にし、決定的な順序で並べる', () => {
    const text = '最初の処理が完了しました、次の処理はまだ実行中です、また最後の処理は未着手です。'
    const diagnostics = run(text, 20)
    expect(diagnostics).toHaveLength(1)
    const replacement = diagnostics[0]!.replacement!
    expect(replacement).toContain('。また最後の処理')
    const alternatives = diagnostics[0]?.alternatives ?? []
    expect(alternatives).toHaveLength(1)
    expect(alternatives[0]).toContain('ました。次の処理')
  })

  test('minLength オプションを尊重し、範囲外は既定値60に戻す', () => {
    const text = 'この機能は入力中の軽量な解析を担当します、また保存時には詳細な解析を実行します。'
    expect(text.length).toBeLessThan(60)
    expect(run(text)).toEqual([])
    expect(run(text, 40)).toHaveLength(1)
    expect(run(text, 100)).toEqual([])
    // 範囲外 (min 20 / max 200) は既定値へフォールバック
    expect(run(text, 5)).toEqual([])
    expect(run(text, 500)).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '絵文字🚀を含む長い説明文です、続きの文章も十分に長いです。'
    const diagnostics = run(text, 20)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe(text)
    expect(d.replacement).toBe(expectedSplit(text, text.indexOf('、')))
  })

  test('alternatives は長さ上限を超えず、超過する場合は提示しない', () => {
    const moderate = `${'長い前置きを繰り返します'.repeat(6)}、${'中くらいの前置きです'.repeat(3)}、続きの文章です。`
    const moderateDiagnostics = run(moderate, 20)
    expect(moderateDiagnostics).toHaveLength(1)
    expect(moderateDiagnostics[0]?.alternatives?.length).toBeGreaterThan(0)
    for (const alternative of moderateDiagnostics[0]?.alternatives ?? []) {
      expect(alternative.length).toBeLessThanOrEqual(MAX_ALTERNATIVE_LENGTH)
    }

    // 置換テキスト全体が上限を超える場合は alternatives を出さない
    // (切り詰めると文の途中で壊れるため)。replacement 自体は保持する。
    const veryLong = `${'長い前置きを繰り返します'.repeat(20)}、続きの文章です。`
    const veryLongDiagnostics = run(veryLong, 20)
    expect(veryLongDiagnostics).toHaveLength(1)
    expect(veryLongDiagnostics[0]!.replacement!.length).toBeGreaterThan(MAX_ALTERNATIVE_LENGTH)
    expect(veryLongDiagnostics[0]?.alternatives).toBeUndefined()
  })
})
