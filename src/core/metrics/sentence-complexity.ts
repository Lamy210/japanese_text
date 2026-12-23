/**
 * 文単位の複雑性スコアリング — SchneeWrite Phase 0 PoC 可視化用
 *
 * 形態素解析が利用できない環境での暫定推定であり、校正診断ではなく
 * エディタ上のヒートマップ表示用の参考指標として設計する。
 * 過大評価を避け、保守的にスコアを算出する。
 */
import { splitSentences, isSubstantiveSentence } from '../text/segmenter'
import { isHeadingLine } from '../rules/shared'

/** 複雑性の段階（4段階） */
export type ComplexityLevel = 'simple' | 'moderate' | 'complex' | 'very-complex'

/** スコア算出に用いる各因子の値 */
export interface ComplexityFactors {
  /** 文の文字数（UTF-16 code unit、前後空白除外） */
  readonly length: number
  /** 読点「、」「，」の数（引用符・括弧内は除外） */
  readonly commaCount: number
  /** 述語の簡易推定数（形態素解析なしの暫定推定） */
  readonly predicateCount: number
  /** 条件節・逆接節の数 */
  readonly clauseCount: number
  /** 括弧・挿入句のペア数 */
  readonly parenthesisCount: number
}

/** 文1件の複雑性スコア結果 */
export interface SentenceComplexity {
  /** 原文書のUTF-16オフセット（絶対位置・開始） */
  readonly start: number
  /** 原文書のUTF-16オフセット（絶対位置・終了 exclusive） */
  readonly end: number
  /** 文テキスト */
  readonly text: string
  /** 0〜10にクランプされたスコア */
  readonly score: number
  /** 複雑性の段階 */
  readonly level: ComplexityLevel
  /** 各因子の内訳 */
  readonly factors: ComplexityFactors
}

/** スコア算出の重み付け定数（後から調整可能） */
export const WEIGHTS = {
  lengthPerChar: 0.05,
  comma: 0.8,
  predicate: 1.5,
  clause: 1.2,
  parenthesis: 0.6,
} as const

/** レベル判定の閾値（後から調整可能） */
export const COMPLEXITY_THRESHOLDS = {
  simpleMax: 2,
  moderateMax: 4.5,
  complexMax: 7,
} as const

// ── 内部ヘルパー ──────────────────────────────────────────────

/** Markdown構造行（見出し・箇条書き・表・コードフェンス・引用）か */
function isStructuralLine(line: string): boolean {
  if (line.trim().length === 0) return true
  if (isHeadingLine(line)) return true
  // 箇条書き・番号リスト
  if (/^\s*[-*+]\s/.test(line)) return true
  if (/^\s*\d+[.)]\s/.test(line)) return true
  // 表
  if (line.includes('|')) return true
  // コードフェンス
  if (/^\s*(?:```|~~~)/.test(line)) return true
  // 引用
  if (/^\s*>/.test(line)) return true
  return false
}

/** テキストからMarkdown構造行を除外し、該当部分を空白で埋めたテキストを返す */
function maskStructuralLines(text: string): string {
  const chars = [...text]
  let lineStart = 0
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || text[i] === '\n') {
      const line = text.slice(lineStart, i)
      if (isStructuralLine(line)) {
        for (let j = lineStart; j < i; j++) {
          chars[j] = ' '
        }
      }
      lineStart = i + 1
    }
  }
  return chars.join('')
}

/** 括弧・引用符のペア範囲を列挙する */
interface Span { start: number; end: number }

function findBracketSpans(text: string): Span[] {
  const pairs: Array<[string, string]> = [
    ['（', '）'], ['(', ')'],
    ['「', '」'], ['『', '』'],
    ['【', '】'], ['［', '］'],
  ]
  const spans: Span[] = []
  for (const [open, close] of pairs) {
    const stack: number[] = []
    for (let i = 0; i < text.length; i++) {
      if (text[i] === open) {
        stack.push(i)
      } else if (text[i] === close) {
        const start = stack.pop()
        if (start !== undefined) {
          spans.push({ start, end: i })
        }
      }
    }
    // 閉じ括弧がない開き括弧は個別スパンとして記録
    for (const unclosed of stack) {
      spans.push({ start: unclosed, end: unclosed })
    }
  }
  return spans
}

/** 指定位置がいずれかの括弧・引用符スパン内にあるか */
function isInsideAnySpan(pos: number, spans: Span[]): boolean {
  for (const s of spans) {
    if (pos > s.start && pos < s.end) return true
  }
  return false
}

/** 括弧・引用符のペア数を数える（閉じなしは1つとして数える） */
function countParentheses(text: string): number {
  const pairs: Array<[string, string]> = [
    ['（', '）'], ['(', ')'],
    ['「', '」'], ['『', '』'],
    ['【', '】'], ['［', '］'],
  ]
  let count = 0
  for (const [open, close] of pairs) {
    const stack: number[] = []
    for (let i = 0; i < text.length; i++) {
      if (text[i] === open) {
        stack.push(i)
      } else if (text[i] === close) {
        if (stack.length > 0) {
          stack.pop()
          count++
        }
      }
    }
    // 閉じ括弧がない開き括弧は1つとして数える
    count += stack.length
  }
  return count
}

/** 括弧・引用符外の読点を数える */
function countCommasOutsideBrackets(text: string, bracketSpans: Span[]): number {
  let count = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if ((ch === '、' || ch === '，') && !isInsideAnySpan(i, bracketSpans)) {
      count++
    }
  }
  return count
}

/**
 * 述語数の簡易推定（形態素解析が使えないため暫定）。
 *
 * 文を読点・条件節マーカーで節に分割し、各節末尾付近に述語らしいパターン
 * があるかを正規表現で検出する。形式名詞「こと」「もの」や漢字のかな送り仮名
 * を誤って述語と数えないよう、助詞接続を排除し保守的に判定する。
 *
 * 精度の限界: 形態素解析がないため、複合動詞の活用語尾を別述語として
 * 過剰検出する可能性がある（例: 「登録する」の「す」と「る」）。これを防ぐため
 * 連続する仮名のまとまりを1つの述語候補として扱い、1節あたり最大1カウントに制限する。
 *
 * @param text - 節区切り前の文テキスト
 * @returns 推定される述語の数
 */
function estimatePredicateCount(text: string): number {
  // 読点・条件節マーカーで節に分割
  const segments = text.split(/、|，|場合|とき|時|ば|たら|なら|ても|でも|ものの|ながら|つつ|ので|ため|のに|ければ|ならば/)
  let count = 0

  // 述語終端パターン：長いマッチから先に試す（「ました」が「ま」+「した」に分解されないよう）
  // 助詞（はがのをにでへと）が続く場合は述語終端ではないため除外
  const predicateEndings = /(?:です|ます|でした|ました|である|だ|ない|たい|れる|られる|せる|させる|る|う|く|す|つ|ぬ|ぶ|む)(?![はがのをにでへと\u3040-\u309f])/g

  for (const seg of segments) {
    const trimmed = seg.trim()
    if (trimmed.length === 0) continue

    // 形式名詞で終わる節は述語とみなさない（例: 「〜すること」「〜なもの」）
    if (/(?:こと|もの|ところ|ため|の)$/.test(trimmed)) continue

    // 節の末尾30文字以内で述語パターンを探す
    const tail = trimmed.slice(-30)
    const matches = tail.match(predicateEndings)
    if (matches && matches.length > 0) {
      // 1節あたり最大1つの述語とする（過大評価防止）
      count++
    }
  }

  return count
}

/**
 * 条件節・逆接節の数を数える。
 * 単純な部分文字列一致で「しば」「ばら」等を拾わないよう、
 * 正規表現の語境界を意識して設計する。
 */
function countClauses(text: string): number {
  let count = 0

  // 長いマーカーから先にマッチさせる（「ならば」が「なら」+「ば」に分解されないよう）
  const patterns: RegExp[] = [
    /場合/g,
    /(?:した|する|され|でき|なり|あり|い|く|る|っ|た|て|な|だ|で)(?:とき|時)/g,
    /ければ/g,
    /ならば/g,
    /たら/g,
    /なら/g,
    /ても/g,
    /でも/g,
    /ものの/g,
    /ながら/g,
    /つつ/g,
    /ので/g,
    /ため/g,
    /のに/g,
    // 「ば」は単独だと「しば」「ばら」等を拾うため、
    // 直前が動詞活用語尾（え段仮名）の場合に限定
    /(?<=[けげせてねべめれ])ば/g,
  ]

  for (const pattern of patterns) {
    const matches = text.match(pattern)
    if (matches) {
      count += matches.length
    }
  }

  return count
}

/** スコアからレベルを判定する */
function toLevel(score: number): ComplexityLevel {
  if (score < COMPLEXITY_THRESHOLDS.simpleMax) return 'simple'
  if (score < COMPLEXITY_THRESHOLDS.moderateMax) return 'moderate'
  if (score < COMPLEXITY_THRESHOLDS.complexMax) return 'complex'
  return 'very-complex'
}

/** 数値を min〜max にクランプする */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

// ── 公開API ───────────────────────────────────────────────────

/**
 * 文単位の暫定複雑性スコアを算出する。
 * 校正診断ではなく可視化用の参考指標。
 *
 * @param text - 解析対象の文書テキスト全体
 * @returns 文ごとの複雑性スコア配列（出現順）
 */
export function scoreSentenceComplexity(text: string): SentenceComplexity[] {
  if (!text || text.trim().length === 0) return []

  // Markdown構造行をマスク
  const masked = maskStructuralLines(text)

  // マスク後のテキストで文分割（オフセットは元テキストと同一）
  const sentences = splitSentences(masked)
  const results: SentenceComplexity[] = []

  for (const span of sentences) {
    const originalText = text.slice(span.start, span.end)

    // 実質のない文はスキップ
    if (!isSubstantiveSentence(originalText)) continue

    // 前後空白を除いた長さを計算
    const trimmed = originalText.trim()
    const length = trimmed.length

    // 括弧・引用符スパンを検出
    const bracketSpans = findBracketSpans(originalText)

    // 各因子を計測
    const commaCount = countCommasOutsideBrackets(originalText, bracketSpans)
    const predicateCount = estimatePredicateCount(originalText)
    const clauseCount = countClauses(originalText)
    const parenthesisCount = countParentheses(originalText)

    // スコア算出
    const raw =
      length * WEIGHTS.lengthPerChar +
      commaCount * WEIGHTS.comma +
      predicateCount * WEIGHTS.predicate +
      clauseCount * WEIGHTS.clause +
      parenthesisCount * WEIGHTS.parenthesis

    const score = clamp(raw, 0, 10)
    const level = toLevel(score)

    results.push({
      start: span.start,
      end: span.end,
      text: originalText,
      score,
      level,
      factors: {
        length,
        commaCount,
        predicateCount,
        clauseCount,
        parenthesisCount,
      },
    })
  }

  return results
}

/**
 * 文ごとの複雑性因子の平均を求める。
 *
 * ダッシュボードで「何が複雑さに効いているか」を示すための集計であり、
 * しきい値判定には使わない。
 *
 * @param results - scoreSentenceComplexity の結果
 * @returns 各因子の平均値（空配列ならすべて0）
 */
export function averageComplexityFactors(
  results: readonly SentenceComplexity[]
): ComplexityFactors {
  if (results.length === 0) {
    return { length: 0, commaCount: 0, predicateCount: 0, clauseCount: 0, parenthesisCount: 0 }
  }
  let length = 0
  let commaCount = 0
  let predicateCount = 0
  let clauseCount = 0
  let parenthesisCount = 0
  for (const r of results) {
    length += r.factors.length
    commaCount += r.factors.commaCount
    predicateCount += r.factors.predicateCount
    clauseCount += r.factors.clauseCount
    parenthesisCount += r.factors.parenthesisCount
  }
  const n = results.length
  return {
    length: length / n,
    commaCount: commaCount / n,
    predicateCount: predicateCount / n,
    clauseCount: clauseCount / n,
    parenthesisCount: parenthesisCount / n,
  }
}

/**
 * スコアの高い文を上位から返す。
 *
 * 同点は文書内の出現順。ダッシュボードで「どの文を直すか」を示すために使う。
 * 入力配列は変更しない。
 *
 * @param results - scoreSentenceComplexity の結果
 * @param limit - 返す最大件数（既定3）
 * @returns スコア降順の文
 */
export function mostComplexSentences(
  results: readonly SentenceComplexity[],
  limit = 3
): SentenceComplexity[] {
  return [...results].sort((a, b) => b.score - a.score || a.start - b.start).slice(0, limit)
}
