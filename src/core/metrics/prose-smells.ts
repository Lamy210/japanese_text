/**
 * Prose Smell集計 — 診断一覧をSmell別に要約する。
 *
 * Dashboard等での可視化用。ルールはSmellへのマッピングを持つ場合のみ
 * 集計対象とし、マッピングのないルールIDは無視する。
 */
import { getProseSmellForRule, type ProseSmellId } from '../rules/smell-mapping'

/** Smell 1件分の件数 */
export interface ProseSmellCount {
  /** 集計対象のSmell */
  readonly smell: ProseSmellId
  /** 該当する診断の件数（1以上） */
  readonly count: number
}

/**
 * ルールIDの並びをSmell別に集計する。
 *
 * 件数の多い順、同数の場合はSmell IDの昇順で返す（表示順を安定させる）。
 * 入力は変更しない。
 */
export function countProseSmells(ruleIds: readonly string[]): ProseSmellCount[] {
  const counts = new Map<ProseSmellId, number>()
  for (const ruleId of ruleIds) {
    const smell = getProseSmellForRule(ruleId)
    if (smell === undefined) continue
    counts.set(smell, (counts.get(smell) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([smell, count]) => ({ smell, count }))
    .sort((a, b) => b.count - a.count || a.smell.localeCompare(b.smell))
}
