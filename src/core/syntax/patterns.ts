/**
 * 構文解析用の共有パターン定義。
 *
 * SimpleSyntaxProvider と SasaraSyntaxProvider で共通利用する
 * 条件節マーカーと接続表現の正規表現パターンを管理する。
 */
import type { ConditionInfo } from './types'

/** sentence-split.ts から再利用する接続表現（談話転換点） */
export const DISCOURSE_STARTERS: readonly string[] = [
  'しかし', 'また', 'さらに', 'ただし', 'なお', 'つまり', 'すなわち', 'そこで',
  'したがって', 'そのため', 'このため', 'その結果', '一方', 'ところが', 'もっとも',
  'ちなみに', '例えば', 'なぜなら', 'そして', 'だが', 'ところで', '要するに',
  '具体的には', '実際に', '同時に', '逆に', '次に', '最後に', '今後'
]

/**
 * 条件表現のパターン。
 *
 * マーカー単体にマッチさせる。`.{0,30}` のような greedy な前置きを使うと
 * 1回のマッチで複数のマーカーを飲み込み、条件節が1つの巨大なスパンに
 * マージされてしまうため使わない。
 * 「が」「から」の単体は格助詞・起点と区別できないため対象外。
 */
export const CONDITION_PATTERNS: ReadonlyArray<{ pattern: RegExp; kind: ConditionInfo['kind'] }> = [
  // 「もし〜なら/ば/たら」はマーカーが離れるため、非貪欲で対応付けする
  { pattern: /(?:もし|仮に).+?(?:ならば|なら|れば|たら)/g, kind: 'if' },
  { pattern: /ならば|であれば|なら/g, kind: 'if' },
  { pattern: /(?:場合|とき|際)(?:には|は)?/g, kind: 'when' },
  { pattern: /ので|だから|ため(?:に)?/g, kind: 'because' },
  { pattern: /ながら|つつ/g, kind: 'while' },
  { pattern: /(?<!ない)(?:限り|以外)(?:は)?/g, kind: 'unless' },
  { pattern: /けれども|けれど|けど|ものの/g, kind: 'although' }
]

/** 主語候補のマーカー（「は」「が」） */
export const SUBJECT_MARKER = /[はが]/g
