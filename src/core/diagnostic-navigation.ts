/**
 * 診断間の移動先を決める純粋関数。
 *
 * - 選択中の診断があれば、表示順で次/前へ移動し、端では反対側へ折り返す。
 * - 選択がなければカーソル位置を基準に、次は start がカーソル以降で最初の診断、
 *   前は end がカーソル以前で最後の診断を選ぶ。該当がなければ折り返す。
 */
export interface DiagnosticPosition {
  readonly id: string
  readonly start: number
  readonly end: number
}

export type DiagnosticDirection = 'next' | 'prev'

export function findAdjacentDiagnostic<T extends DiagnosticPosition>(
  items: readonly T[],
  currentId: string | null,
  cursor: number,
  direction: DiagnosticDirection
): T | undefined {
  if (items.length === 0) return undefined
  const currentIndex = currentId === null ? -1 : items.findIndex((item) => item.id === currentId)
  if (currentIndex >= 0) {
    const step = direction === 'next' ? 1 : -1
    return items[(currentIndex + step + items.length) % items.length]
  }
  if (direction === 'next') {
    return items.find((item) => item.start >= cursor) ?? items[0]
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item !== undefined && item.end <= cursor) return item
  }
  return items[items.length - 1]
}
