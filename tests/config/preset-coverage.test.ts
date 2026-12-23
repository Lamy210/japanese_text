import { describe, expect, test } from 'vitest'
import { getPreset } from '../../src/core/config/presets'
import { listRuleManifests } from '../../src/core/rules/registry'

const FULL_PRESETS = ['general', 'technical', 'strict'] as const

describe('builtin presets', () => {
  // 新しいルールをプリセットへ入れ忘れると、UI上で「未適用」のまま
  // 気づかれないため、全登録ルールが適用されることを保証する。
  test.each(FULL_PRESETS)('%s applies every registered rule', (name) => {
    const preset = getPreset(name)
    expect(preset).toBeDefined()
    const ruleIds = listRuleManifests().map((m) => m.id)
    expect(ruleIds.length).toBeGreaterThan(0)
    const missing = ruleIds.filter((id) => !(id in (preset?.rules ?? {})))
    expect(missing).toEqual([])
  })

  test('minimal keeps heuristic rules unapplied', () => {
    const preset = getPreset('minimal')
    expect(preset?.rules['style/sentence-split']).toBeUndefined()
    expect(preset?.rules['typography/full-width-space']).toBeDefined()
  })
})
