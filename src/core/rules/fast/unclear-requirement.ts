/**
 * 不明確な要件ルール
 *
 * style/unclear-requirement: 仕様書・要件定義で「合否を判定できない要求」を検出する。
 * weak-specification が判断基準のない修飾語 (適切に、必要に応じて等) を扱うのに対し、
 * こちらは未決定・後回し・主観的評価・参照先の欠落など、要求自体が確定していない
 * 表現を対象とする。自動修正は行わない (補うべき内容は文脈依存のため)。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

interface UnclearRequirementEntry {
  pattern: RegExp
  note: string
  /** 空欄テンプレート（プレースホルダーのみ・値は捏造しない） */
  template?: string
}

const ENTRIES: readonly UnclearRequirementEntry[] = [
  {
    pattern: /要検討|検討中|検討予定/g,
    note: '検討の結果どう扱うかが不明確です。決定条件と期限を記述してください。',
    template: '[決定条件と期限を記述]'
  },
  {
    pattern: /(?:する|した|される)予定/g,
    note: '実施時期や条件が不明確です。期限と判断条件を記述してください。',
    template: '[期限と判断条件を記述]'
  },
  {
    pattern: /可能性があ(?:る|ります)|可能性が高い/g,
    note: '判断基準が不明確です。どの条件でそう判断するかを記述してください。',
    template: '[判断条件を記述]'
  },
  {
    pattern: /なるべく|できるだけ/g,
    note: '上限や優先順位が不明確です。達成すべき数値や条件を記述してください。',
    template: '[達成すべき数値や条件を記述]'
  },
  {
    pattern: /必要(?:なら|であれば)/g,
    note: '誰が何を基準に判断するかが不明確です。判断条件を記述してください。',
    template: '[判断条件を記述]の場合に'
  },
  {
    pattern: /任意(?:で|に)/g,
    note: '必須か任意かの区別と既定値が不明確です。対象と既定動作を記述してください。',
    template: '[必須または任意を指定]（既定: [既定値を記述]）'
  },
  {
    pattern: /未定(?!義)|(?<![A-Za-z])TBD(?![A-Za-z])/g,
    note: '値や期限が未確定です。確定時期と決定者を記述してください。',
    template: '[確定時期と決定者を記述]'
  },
  {
    pattern: /後日(?!談)|そのうち/g,
    note: '時期が不明確です。具体的な期限を記述してください。',
    template: '[具体的な期限を記述]'
  },
  {
    pattern: /目指(?:す|します)|目標と(?:する|します)/g,
    note: '達成基準が不明確です。測定できる指標を記述してください。',
    template: '[測定可能な指標を記述]'
  },
  {
    pattern: /使いやすい|分かりやすい|見やすい|読みやすい/g,
    note: '評価基準が主観的です。誰が何を測って判断するかを記述してください。',
    template: '[評価基準と測定方法を記述]'
  },
  {
    pattern: /適度(?:に|な)/g,
    note: '程度が不明確です。上下限を数値で記述してください。',
    template: '[下限値]〜[上限値]'
  },
  {
    pattern: /別途/g,
    note: '参照先が不明確です。どこに記載されているかを明記してください。',
    template: '[参照先を明記]'
  }
]

export const unclearRequirementRule: CoreRule = {
  id: 'style/unclear-requirement',
  category: 'style',
  tier: 'fast',
  description:
    '仕様書・要件定義で要求が確定していない表現 (未定、TBD、検討中、なるべく、別途等) を検出します。判断条件・期限・測定可能な基準の明記を促す情報診断で、自動修正は行いません。',
  defaultSeverity: 'info',
  run: (ctx): RawDiagnostic[] => {
    const results: RawDiagnostic[] = []
    // 同一spanの重複を避ける (複数エントリの正規表現が重なる場合への備え)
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
        const diagnostic: RawDiagnostic = {
          start,
          end,
          message: `不明確な要件「${match[0]}」: ${entry.note}`,
          fixKind: entry.template ? 'suggestion' : 'none'
        }
        if (entry.template) {
          diagnostic.alternatives = [entry.template]
        }
        results.push(diagnostic)
      }
    }
    return results.sort((a, b) => a.start - b.start || a.end - b.end)
  }
}
