/**
 * データ量の単位表記 (KB/MB/GB/TB と KiB/MiB/GiB/TiB) が文書内で混在している
 * 箇所を検出するルール。
 *
 * SI 接頭辞 (1 KB = 1000 B) と IEC 接頭辞 (1 KiB = 1024 B) は意味が異なるため、
 * 置換は提案せず表記の統一だけを促す。多数派の系統を文書の表記とみなし、
 * 少数派の単位が使われている箇所を報告する（同数の場合は IEC 側を報告）。
 * マスク済みのコード・URL は対象外。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

const DATA_UNIT = /(?<![A-Za-z0-9])([KMGT])(i?)B(?![A-Za-z])/g

interface Occurrence {
  readonly start: number
  readonly end: number
  readonly unit: string
  readonly iec: boolean
}

export const unitNotationConsistencyRule: CoreRule = {
  id: 'typography/unit-notation-consistency',
  category: 'typography',
  tier: 'fast',
  description: 'データ量の単位表記 (KB/KiB など) が文書内で混在している箇所を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const occurrences: Occurrence[] = []
    const pattern = new RegExp(DATA_UNIT.source, 'g')
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      occurrences.push({
        start: match.index,
        end: match.index + match[0].length,
        unit: match[0],
        iec: match[2] === 'i'
      })
    }
    if (occurrences.length === 0) return []

    const iecCount = occurrences.filter((o) => o.iec).length
    const siCount = occurrences.length - iecCount
    if (iecCount === 0 || siCount === 0) return []

    // 少数派を報告する。同数の場合は IEC 側を報告する。
    const reportIec = iecCount <= siCount
    const majoritySample = reportIec
      ? occurrences.find((o) => !o.iec)!.unit
      : occurrences.find((o) => o.iec)!.unit

    return occurrences
      .filter((o) => o.iec === reportIec)
      .map((o) => ({
        start: o.start,
        end: o.end,
        message: `表記の混在: 「${o.unit}」と「${majoritySample}」が使われています。文書内で単位表記を統一してください。`,
        fixKind: 'none' as const
      }))
  }
}
