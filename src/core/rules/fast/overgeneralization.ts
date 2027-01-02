/**
 * 過剰一般化・断定を検出するルール
 *
 * wording/overgeneralization: 「必ず」「すべて」「絶対に」など、根拠なしに
 * 一般化・断定する表現を検出する。自動修正は行わない (文脈依存のため)。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

/** 過剰一般化・断定のエントリ */
const ENTRIES: ReadonlyArray<{
  pattern: RegExp
  note: string
}> = [
  {
    pattern: /必ず|かならず/g,
    note: '「必ず」は強い断定です。例外や条件がないか確認してください。'
  },
  {
    pattern: /すべて|全て|全部/g,
    note: '「すべて」は範囲が広すぎる可能性があります。例外や適用外がないか確認してください。'
  },
  {
    pattern: /絶対に|ぜったいに/g,
    note: '「絶対に」は過度な強調です。根拠が明確か確認してください。'
  },
  {
    pattern: /誰でも|だれでも|誰しも/g,
    note: '「誰でも」は対象を限定していません。例外や前提条件がないか確認してください。'
  },
  {
    pattern: /常に|つねに|いつも/g,
    note: '「常に」は時間的・状況的な例外を排除します。例外ケースがないか確認してください。'
  },
  {
    pattern: /一切|いっさい/g,
    note: '「一切」は完全否定です。例外や許容範囲がないか確認してください。'
  }
]

/** 例外・条件を示す語（これらが近傍にあれば除外） */
const EXCEPTION_PATTERNS = /ただし|但し|例外|場合によ(?:る|り|れ)|一部|一部を除く|基本的に|原則として|一般的には|通常|普通|まれに|稀に|ときどき|時々|しばしば|頻繁に|たまに|時には|場合によっては|条件付き|限定的|特定の|一部の/

export const overgeneralizationRule: CoreRule = {
  id: 'wording/overgeneralization',
  category: 'wording',
  tier: 'fast',
  description:
    '「必ず」「すべて」「絶対に」などの過剰な一般化・断定表現を検出します。根拠や例外の有無を確認するための情報診断です。',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const results: RawDiagnostic[] = []
    const seenSpans = new Set<string>()

    for (const entry of ENTRIES) {
      const re = new RegExp(entry.pattern.source, entry.pattern.flags)
      let match: RegExpExecArray | null
      while ((match = re.exec(ctx.maskedText)) !== null) {
        const start = match.index
        const end = start + match[0].length
        const span = `${start}:${end}`
        if (seenSpans.has(span)) continue
        seenSpans.add(span)

        // 前後50文字以内に例外・条件語があれば除外
        const contextStart = Math.max(0, start - 50)
        const contextEnd = Math.min(ctx.maskedText.length, end + 50)
        const context = ctx.maskedText.slice(contextStart, contextEnd)
        if (EXCEPTION_PATTERNS.test(context)) continue

        results.push({
          start,
          end,
          message: `過剰な一般化「${match[0]}」: ${entry.note}`,
          fixKind: 'none'
        })
      }
    }

    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
