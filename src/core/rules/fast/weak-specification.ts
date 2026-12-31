/**
 * 弱い仕様表現ルール
 *
 * style/weak-specification: 仕様書・要件定義で「基準が曖昧な要求」を検出する。
 * 判断・数値・条件が読み手に委ねられている表現だけを対象とし、
 * 自動修正は行わない (置換は文脈依存で、意味を変える恐れがある)。
 */

import type { CoreRule, RawDiagnostic } from '../../types'

interface WeakSpecificationEntry {
  pattern: RegExp
  note: string
  /** 空欄テンプレート（プレースホルダーのみ・値は捏造しない） */
  template?: string
}

const ENTRIES: readonly WeakSpecificationEntry[] = [
  {
    pattern: /(?<!不)適切に/g,
    note: '「適切」の基準が不明確です。何を満たせば適切かを条件・数値で記述してください。',
    template: '[適切な条件を記述]'
  },
  {
    pattern: /(?<!不)適切な/g,
    note: '「適切」の基準が不明確です。判断基準を条件・数値で記述してください。',
    template: '[適切な条件を記述]'
  },
  {
    pattern: /必要に応じて/g,
    note: '判断条件が不明確です。誰が何を基準に判断するかを記述してください。',
    template: '[判断条件を記述]の場合に'
  },
  {
    pattern: /原則として/g,
    note: '例外条件が不明確です。原則と例外をそれぞれ明記してください。',
    template: '[原則の内容]（例外: [例外条件を記述]）'
  },
  {
    pattern: /基本的に/g,
    note: '例外の範囲が不明確です。基本ケースと例外を分けて記述してください。',
    template: '[基本ケースを記述]（例外: [例外条件を記述]）'
  },
  {
    pattern: /可能な限り|できる限り/g,
    note: '上限・制約が不明確です。達成すべき範囲を数値や条件で記述してください。',
    template: '[達成すべき範囲を記述]'
  },
  {
    pattern: /迅速に|早急に|速やかに/g,
    note: '目標時間が不明確です。期限や応答時間を数値で記述してください。',
    template: '[期限または応答時間を記述]以内に'
  },
  {
    pattern: /随時/g,
    note: '頻度・タイミングが不明確です。実行条件や周期を記述してください。',
    template: '[実行条件や周期を記述]'
  },
  {
    pattern: /柔軟に/g,
    note: '何をどこまで変更できるかが不明確です。許容範囲を記述してください。',
    template: '[許容範囲を記述]'
  },
  {
    pattern: /(?<!不)十分に/g,
    note: '必要量が不明確です。具体的な基準や数値を記述してください。',
    template: '[具体的な基準や数値を記述]'
  },
  {
    pattern: /しっかり(?:と)?/g,
    note: '動作や基準が不明確です。確認項目を具体的に列挙してください。',
    template: '[確認項目を列挙]'
  },
  {
    pattern: /望ましい/g,
    note: '必須か推奨か不明確です。MUST / SHOULD の別を明記してください。',
    template: '[MUST または SHOULD を指定]'
  },
  {
    pattern: /場合によっては/g,
    note: '条件が不明確です。場合分けの条件を列挙してください。',
    template: '[条件を列挙]の場合'
  },
  {
    pattern: /極力/g,
    note: '達成基準が不明確です。具体的な条件を記述してください。',
    template: '[達成基準を記述]'
  }
]

export const weakSpecificationRule: CoreRule = {
  id: 'style/weak-specification',
  category: 'style',
  tier: 'fast',
  description:
    '仕様書・要件定義で基準が曖昧な要求表現 (適切に、必要に応じて、原則として、迅速に等) を検出します。判断基準・数値・例外条件の明記を促す情報診断で、自動修正は行いません。',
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
          message: `弱い仕様表現「${match[0]}」: ${entry.note}`,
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
