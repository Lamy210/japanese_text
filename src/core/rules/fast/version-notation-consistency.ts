/**
 * バージョン表記の混在を検出するルール。
 *
 * 同じ文書で「v1.2」と「ver.1.2」「version 1.2」のような接頭辞が混在して
 * いる場合、少数派の表記を報告する。ピリオドや空白の有無は接頭辞の種類
 * として正規化し、英数字の一部（dev1.2、IPv4 など）は対象外とする。
 * 自動修正はしない（どちらに統一するかは書き手が決めるため）。
 */
import type { CoreRule, RawDiagnostic } from '../../types'

type VersionStyle = 'v' | 'ver' | 'version'

interface VersionOccurrence {
  readonly style: VersionStyle
  readonly start: number
  readonly end: number
  readonly text: string
}

const VERSION_PATTERN =
  /(?<![A-Za-z0-9_])(?:(version)[ \t]+|(ver)\.?[ \t]*|(v))([0-9]+(?:\.[0-9]+)*)/gi

const STYLE_PRIORITY: Record<VersionStyle, number> = { v: 0, ver: 1, version: 2 }

export const versionNotationConsistencyRule: CoreRule = {
  id: 'typography/version-notation-consistency',
  category: 'typography',
  tier: 'fast',
  description: 'v1.2 と ver.1.2 などバージョン表記の接頭辞が混在している箇所を検出します',
  defaultSeverity: 'info',
  run(ctx): RawDiagnostic[] {
    const occurrences: VersionOccurrence[] = []
    const pattern = new RegExp(VERSION_PATTERN.source, VERSION_PATTERN.flags)
    let match: RegExpExecArray | null
    while ((match = pattern.exec(ctx.maskedText)) !== null) {
      const style: VersionStyle = match[1] !== undefined ? 'version' : match[2] !== undefined ? 'ver' : 'v'
      occurrences.push({
        style,
        start: match.index,
        end: match.index + match[0].length,
        text: match[0]
      })
    }

    const counts = new Map<VersionStyle, number>()
    const samples = new Map<VersionStyle, string>()
    for (const occurrence of occurrences) {
      counts.set(occurrence.style, (counts.get(occurrence.style) ?? 0) + 1)
      if (!samples.has(occurrence.style)) samples.set(occurrence.style, occurrence.text)
    }
    if (counts.size < 2) return []

    const majority = [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || STYLE_PRIORITY[a[0]] - STYLE_PRIORITY[b[0]]
    )[0]![0]
    const majoritySample = samples.get(majority) ?? majority

    const results: RawDiagnostic[] = []
    for (const occurrence of occurrences) {
      if (occurrence.style === majority) continue
      results.push({
        start: occurrence.start,
        end: occurrence.end,
        message: `バージョン表記の混在: 「${occurrence.text}」と「${majoritySample}」形式が使われています。文書内で表記を統一してください。`,
        fixKind: 'none'
      })
    }
    return results
  }
}
