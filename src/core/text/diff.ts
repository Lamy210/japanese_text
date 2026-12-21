/**
 * テキスト差分ユーティリティ
 *
 * リファクタリング前後の比較表示 (インラインdiff UI) 用の決定的な差分。
 * サロゲートペアを壊さないよう code point 単位で比較し、
 * 隣接する同一種別のセグメントは結合して返す。
 */

export type DiffSegmentType = 'equal' | 'insert' | 'delete'

export interface DiffSegment {
  type: DiffSegmentType
  text: string
}

/** LCSテーブルの上限セル数。超えた場合は詳細を諦め全体の置換として返す */
const MAX_LCS_CELLS = 400_000

function pushSegment(segments: DiffSegment[], type: DiffSegmentType, text: string): void {
  const last = segments[segments.length - 1]
  if (last !== undefined && last.type === type) {
    last.text += text
  } else {
    segments.push({ type, text })
  }
}

/** 共通の前後を除いた中央部分を LCS で比較する */
function lcsDiff(a: readonly string[], b: readonly string[]): DiffSegment[] {
  const n = a.length
  const m = b.length
  if (n === 0 && m === 0) return []
  if (n === 0) return [{ type: 'insert', text: b.join('') }]
  if (m === 0) return [{ type: 'delete', text: a.join('') }]
  if (n * m > MAX_LCS_CELLS) {
    // 計算量・メモリの上限。詳細な差分は表示せず全体の置換として扱う
    return [
      { type: 'delete', text: a.join('') },
      { type: 'insert', text: b.join('') }
    ]
  }

  const width = m + 1
  const table = new Int32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = a[i] === b[j]
        ? table[(i + 1) * width + (j + 1)]! + 1
        : Math.max(table[(i + 1) * width + j]!, table[i * width + (j + 1)]!)
    }
  }

  const out: DiffSegment[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pushSegment(out, 'equal', a[i]!)
      i++
      j++
    } else if (table[(i + 1) * width + j]! >= table[i * width + (j + 1)]!) {
      pushSegment(out, 'delete', a[i]!)
      i++
    } else {
      pushSegment(out, 'insert', b[j]!)
      j++
    }
  }
  while (i < n) {
    pushSegment(out, 'delete', a[i]!)
    i++
  }
  while (j < m) {
    pushSegment(out, 'insert', b[j]!)
    j++
  }
  return out
}

/**
 * before → after の差分セグメント列を返す。
 * equal は両方に、delete は before のみ、insert は after のみに存在する。
 */
export function diffTexts(before: string, after: string): DiffSegment[] {
  if (before === after) {
    return before === '' ? [] : [{ type: 'equal', text: before }]
  }

  const a = Array.from(before)
  const b = Array.from(after)

  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }

  const segments: DiffSegment[] = []
  if (prefix > 0) pushSegment(segments, 'equal', a.slice(0, prefix).join(''))
  for (const segment of lcsDiff(a.slice(prefix, a.length - suffix), b.slice(prefix, b.length - suffix))) {
    pushSegment(segments, segment.type, segment.text)
  }
  if (suffix > 0) pushSegment(segments, 'equal', a.slice(a.length - suffix).join(''))
  return segments
}
