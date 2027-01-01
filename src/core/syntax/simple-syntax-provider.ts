/**
 * SimpleSyntaxProvider — fast ルールベースのフォールバック構文プロバイダ。
 *
 * 係り受け解析を必要とせず、文分割・条件マーカー・助詞パターンから
 * 簡易的な構情情報を抽出する。sasara がロードできない場合のフォールバック。
 *
 * 抽出ロジック:
 * - 節: 読点(、)と条件マーカーで区切られたテキスト断片
 * - 条件節: DISCOURSE_STARTERS + 条件表現パターン
 * - 主語候補: 「は」「が」助詞の直前の名詞句
 */
import type { SyntaxProvider, SyntaxView, ClauseInfo, ConditionInfo, SubjectCandidate } from './types'

/** sentence-split.ts から再利用する接続表現 */
const DISCOURSE_STARTERS: readonly string[] = [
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
const CONDITION_PATTERNS: ReadonlyArray<{ pattern: RegExp; kind: ConditionInfo['kind'] }> = [
  // 「もし〜なら/ば/たら」はマーカーが離れるため、非貪欲で対応付けする
  { pattern: /(?:もし|仮に).+?(?:ならば|なら|れば|たら)/g, kind: 'if' },
  { pattern: /ならば|であれば|なら/g, kind: 'if' },
  { pattern: /(?:場合|とき|際)(?:には|は)?/g, kind: 'when' },
  { pattern: /ので|だから|ため(?:に)?/g, kind: 'because' },
  { pattern: /ながら|つつ/g, kind: 'while' },
  { pattern: /(?<!ない)(?:限り|以外)(?:は)?/g, kind: 'unless' },
  { pattern: /けれども|けれど|けど|ものの/g, kind: 'although' }
]

/** 同一 kind で一方が他方を包含する場合、より具体的な長いスパンだけを残す */
function dropContainedSpans(conditions: ConditionInfo[]): ConditionInfo[] {
  return conditions.filter((c, i) =>
    !conditions.some((other, j) =>
      j !== i &&
      other.kind === c.kind &&
      other.start <= c.start &&
      other.end >= c.end &&
      (other.end - other.start) > (c.end - c.start)
    )
  )
}

/** 主語候補の抽出: 「は」「が」の直前名詞句 */
const SUBJECT_MARKER = /[はが]/g

export class SimpleSyntaxProvider implements SyntaxProvider {
  readonly id = 'simple'

  private available = true

  isAvailable(): boolean {
    return this.available
  }

  analyze(text: string, sentenceStart: number, sentenceEnd: number): SyntaxView | null {
    if (!text || text.trim().length === 0) return null

    const clauses = this.extractClauses(text, sentenceStart)
    const conditions = this.extractConditions(text, sentenceStart)
    const subjectCandidates = this.extractSubjectCandidates(text, sentenceStart)

    return {
      sentenceStart,
      sentenceEnd,
      clauses,
      conditions,
      subjectCandidates,
      providerId: this.id
    }
  }

  /**
   * 読点と条件マーカーで節に分割する。
   * 括弧内は分割しない。
   */
  private extractClauses(text: string, baseOffset: number): ClauseInfo[] {
    const clauses: ClauseInfo[] = []
    let depth = 0
    let lastSplit = 0

    for (let i = 0; i < text.length; i++) {
      const ch = text[i]
      if (ch === '（' || ch === '(' || ch === '「' || ch === '『') depth++
      else if (ch === '）' || ch === ')' || ch === '」' || ch === '』') depth--
      else if (ch === '、' && depth === 0) {
        const clauseText = text.slice(lastSplit, i).trim()
        if (clauseText.length > 0) {
          clauses.push({
            start: baseOffset + lastSplit,
            end: baseOffset + i,
            text: clauseText,
            type: this.classifyClauseType(clauseText)
          })
        }
        lastSplit = i + 1
      }
    }

    // 最後の節
    const lastText = text.slice(lastSplit).trim()
    if (lastText.length > 0) {
      clauses.push({
        start: baseOffset + lastSplit,
        end: baseOffset + text.length,
        text: lastText,
        type: 'main'
      })
    }

    return clauses
  }

  /** 節の種類を判定する */
  private classifyClauseType(text: string): ClauseInfo['type'] {
    for (const starter of DISCOURSE_STARTERS) {
      if (text.startsWith(starter)) return 'subordinate'
    }
    for (const { pattern } of CONDITION_PATTERNS) {
      // テスト用に正規表現をリセット
      const re = new RegExp(pattern.source, pattern.flags)
      if (re.test(text)) return 'conditional'
    }
    return 'main'
  }

  /** 条件表現を抽出する */
  private extractConditions(text: string, baseOffset: number): ConditionInfo[] {
    const conditions: ConditionInfo[] = []

    // 同一spanの重複を避ける (複数パターンが重なる場合への備え)
    const seenSpans = new Set<string>()
    for (const { pattern, kind } of CONDITION_PATTERNS) {
      const re = new RegExp(pattern.source, pattern.flags)
      let match: RegExpExecArray | null
      while ((match = re.exec(text)) !== null) {
        const span = `${match.index}:${match.index + match[0].length}`
        if (seenSpans.has(span)) continue
        seenSpans.add(span)
        conditions.push({
          start: baseOffset + match.index,
          end: baseOffset + match.index + match[0].length,
          text: match[0],
          kind
        })
      }
    }

    return dropContainedSpans(conditions)
      .sort((a, b) => a.start - b.start || a.end - b.end)
  }

  /** 「は」「が」の直前から名詞句を抽出して主語候補とする */
  private extractSubjectCandidates(text: string, baseOffset: number): SubjectCandidate[] {
    const candidates: SubjectCandidate[] = []
    const seen = new Set<number>()
    let match: RegExpExecArray | null

    const re = new RegExp(SUBJECT_MARKER.source, SUBJECT_MARKER.flags)
    while ((match = re.exec(text)) !== null) {
      const markerPos = match.index
      // マーカーの直前から名詞らしい文字列を後方検索
      let nounEnd = markerPos
      let nounStart = markerPos
      while (nounStart > 0) {
        const prevChar = text[nounStart - 1]
        // 漢字・カタカナ・ひらがなの連続を名詞句として扱う
        if (/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u30a0-\u30ff\u3040-\u309f]/.test(prevChar)) {
          nounStart--
        } else {
          break
        }
      }

      const nounText = text.slice(nounStart, nounEnd)
      if (nounText.length >= 2 && !seen.has(nounStart)) {
        seen.add(nounStart)
        candidates.push({
          start: baseOffset + nounStart,
          end: baseOffset + nounEnd,
          text: nounText,
          confidence: 0.5 // SimpleSyntaxProvider は固定的に低信頼度
        })
      }
    }

    return candidates.sort((a, b) => a.start - b.start)
  }
}
