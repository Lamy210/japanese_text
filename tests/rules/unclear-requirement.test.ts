import { describe, expect, test } from 'vitest'
import { runSingleRule, testConfig } from '../helpers'
import { getPreset } from '../../src/core/config/presets'
import { collectSafeFixes } from '../../src/core/formatter/formatter'
import { getProseSmellForRule, IMPLEMENTED_SMELLS } from '../../src/core/rules/smell-mapping'
import { getIntentMapForRule } from '../../src/core/refactor/intent-registry'

const id = 'style/unclear-requirement'
const check = (text: string) => runSingleRule(id, text, testConfig())

describe('style/unclear-requirement: 不明確な要件', () => {
  test.each([
    ['この項目は要検討とする。', '要検討'],
    ['方式は検討中である。', '検討中'],
    ['移行は検討予定です。', '検討予定'],
    ['来月リリースする予定です。', 'する予定'],
    ['再設計した予定はない。', 'した予定'],
    ['順次公開される予定である。', 'される予定'],
    ['失敗する可能性がある。', '可能性がある'],
    ['遅延の可能性があります。', '可能性があります'],
    ['影響は大きいと見られる可能性が高い。', '可能性が高い'],
    ['なるべく早く返す。', 'なるべく'],
    ['できるだけまとめる。', 'できるだけ'],
    ['必要なら再実行する。', '必要なら'],
    ['必要であれば通知する。', '必要であれば'],
    ['任意でコメントを付与できる。', '任意で'],
    ['任意に並び替えられる。', '任意に'],
    ['担当者は未定である。', '未定'],
    ['対応方針はTBDとする。', 'TBD'],
    ['詳細は後日共有する。', '後日'],
    ['そのうち対応する。', 'そのうち'],
    ['応答速度の向上を目指す。', '目指す'],
    ['可用性99.9%を目指します。', '目指します'],
    ['即時反映を目標とする。', '目標とする'],
    ['月次運用を目標とします。', '目標とします'],
    ['画面は使いやすいこと。', '使いやすい'],
    ['操作は分かりやすいこと。', '分かりやすい'],
    ['一覧は見やすいこと。', '見やすい'],
    ['文章は読みやすいこと。', '読みやすい'],
    ['適度に余白を設ける。', '適度に'],
    ['適度な間隔を空ける。', '適度な'],
    ['制約は別途記載する。', '別途']
  ])('「%s」から「%s」を検出する', (text, phrase) => {
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(text.slice(d.start, d.end)).toBe(phrase)
    expect(d.ruleId).toBe(id)
    // 空欄テンプレートを suggestion として提示する（自動適用はされない）
    expect(d.fixKind).toBe('suggestion')
    expect(d.alternatives).toBeDefined()
    expect(d.alternatives!.length).toBeGreaterThanOrEqual(1)
    expect(d.alternatives![0]).toMatch(/^\[/)
    expect(d.replacement).toBeUndefined()
    expect(collectSafeFixes(diagnostics)).toEqual([])
  })

  test('同じ文内の複数の表現を位置順に検出する', () => {
    const text = '担当者は未定で、期限も後日決める。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(text.slice(diagnostics[0]!.start, diagnostics[0]!.end)).toBe('未定')
    expect(text.slice(diagnostics[1]!.start, diagnostics[1]!.end)).toBe('後日')
    expect(diagnostics[0]!.start).toBeLessThan(diagnostics[1]!.start)
  })

  test('同じ表現の複数出現をそれぞれ検出する', () => {
    const text = 'Aは別途、Bも別途とする。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).not.toBe(diagnostics[1]!.start)
  })

  test('具体的な基準がある文は検出しない', () => {
    expect(check('応答時間は10秒以内とする。')).toEqual([])
    expect(check('最大3回まで再試行する。')).toEqual([])
    expect(check('期限は2026年12月31日とする。')).toEqual([])
  })

  test('複合語の一部や予定どおりの文は検出しない', () => {
    expect(check('未定義の値は無視する。')).toEqual([])
    expect(check('後日談を章末に置く。')).toEqual([])
    expect(check('予定どおり処理が完了した。')).toEqual([])
    expect(check('案を検討した結果、採用とした。')).toEqual([])
    expect(check('TBDX は識別子である。')).toEqual([])
    expect(check('XTBD は識別子である。')).toEqual([])
  })

  test('コード・URL内の表現は検出しない', () => {
    expect(check('`未定` はコード例です。')).toEqual([])
    expect(check('```text\n後日\n```')).toEqual([])
    expect(check('https://example.com/未定')).toEqual([])
  })

  test('サロゲートペアを含んでも UTF-16 オフセットを保持する', () => {
    const text = '🚀未定の項目を確認する。'
    const diagnostics = check(text)
    expect(diagnostics).toHaveLength(1)
    expect(diagnostics[0]!.start).toBe(text.indexOf('未定'))
  })

  test('General / Technical / Strict で有効、Minimal では無効', () => {
    for (const preset of ['general', 'technical', 'strict'] as const) {
      expect(getPreset(preset)?.rules[id]).toEqual({ enabled: true, severity: 'info' })
    }
    expect(getPreset('minimal')?.rules[id]).toBeUndefined()
  })

  test('Prose Smell「曖昧な要件」にマップされる', () => {
    expect(getProseSmellForRule(id)).toBe('unclear-requirement')
    expect(IMPLEMENTED_SMELLS).toContain('unclear-requirement')
  })

  test('P2-5: テンプレートはプレースホルダーのみで数値や日付を捏造しない', () => {
    const diagnostics = check('担当者は未定である。期限は後日決める。')
    expect(diagnostics.length).toBeGreaterThanOrEqual(2)
    for (const d of diagnostics) {
      expect(d.fixKind).toBe('suggestion')
      expect(d.alternatives).toBeDefined()
      expect(d.replacement).toBeUndefined()
      for (const alt of d.alternatives!) {
        expect(alt).toMatch(/\[.+\]/)
        expect(alt).not.toMatch(/\d{4}[-\/年]/)
        expect(alt).not.toMatch(/\d+[%％秒分時間回個件]/)
      }
    }
  })

  test('P2-5: 候補の意図は plainer として登録されている', () => {
    const diagnostics = check('担当者は未定である。')
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.alternatives).toBeDefined()
    const intentMap = getIntentMapForRule(id, '未定', d.alternatives!)
    expect(intentMap).toBeDefined()
    for (const alt of d.alternatives!) {
      expect(intentMap!.get(alt)).toBe('plainer')
    }
  })
})
