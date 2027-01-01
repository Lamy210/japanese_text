/**
 * SasaraSyntaxProvider — sasara による文節単位係り受け解析プロバイダ。
 *
 * optional provider として動作し、ロード失敗時は呼び出し側が
 * SimpleSyntaxProvider にフォールバックする。
 *
 * sasara は kuromojin のトークン形式を期待するため、
 * Lindera MorphToken は sasara-adapter.ts で変換してから渡す。
 *
 * ライセンス: コード MIT / モデル CC BY-SA 4.0 (UD_Japanese-GSD)
 */
import type { SyntaxProvider, SyntaxView, ClauseInfo, ConditionInfo, SubjectCandidate } from './types'
import type { MorphToken } from '../nlp/types'
import { morphTokensToKuromoji } from '../nlp/sasara-adapter'
import { CONDITION_PATTERNS, SUBJECT_MARKER } from './patterns'

/** sasara の Bunsetsu 型（npm パッケージから import せず最小限を宣言） */
interface Bunsetsu {
  readonly index: number
  readonly surface: string
  readonly head: number | null
  readonly tokens: ReadonlyArray<{ readonly surface_form: string; readonly pos: string; readonly word_position: number }>
  readonly confidence?: { readonly score: number; readonly probability: number; readonly forced: boolean } | null
}

/** sasara の Parser 型（loadParser が返すオブジェクトの最小インターフェース） */
interface SasaraParser {
  parseSync(tokens: readonly unknown[]): Bunsetsu[]
}

export class SasaraSyntaxProvider implements SyntaxProvider {
  readonly id = 'sasara'

  private parser: SasaraParser | null = null
  private loadPromise: Promise<boolean> | null = null

  /** ブラウザ環境でのデフォルトモデル URL（Vite プラグインで public/ にコピー済み） */
  private static readonly DEFAULT_MODEL_URL = '/dictionaries/sasara/model.json'

  /**
   * sasara を非同期でロードする。
   * ブラウザ環境では modelUrl が未指定時に DEFAULT_MODEL_URL を使用する。
   * Node.js 環境（テスト等）では省略可能（自動解決）。
   */
  async load(options?: { modelUrl?: string; dicPath?: string }): Promise<boolean> {
    if (this.parser !== null) return true
    if (this.loadPromise !== null) return this.loadPromise

    this.loadPromise = (async () => {
      try {
        // 動的 import でバンドル時の依存を遅延解決
        const sasara = await import('sasara')
        const loadOptions: Record<string, unknown> = {}
        // ブラウザ環境ではデフォルトURLでモデルをfetch、Node.jsではsasaraの自動解決に委ねる
        const modelUrl = options?.modelUrl
          ?? (typeof window !== 'undefined' ? SasaraSyntaxProvider.DEFAULT_MODEL_URL : undefined)
        if (modelUrl) {
          const response = await fetch(modelUrl)
          if (!response.ok) throw new Error(`Failed to fetch sasara model: ${response.status}`)
          loadOptions.model = await response.json()
        }
        if (options?.dicPath) {
          loadOptions.dicPath = options.dicPath
        }
        this.parser = await sasara.loadParser(loadOptions) as unknown as SasaraParser
        return true
      } catch {
        this.parser = null
        return false
      }
    })()

    return this.loadPromise
  }

  isAvailable(): boolean {
    return this.parser !== null
  }

  /**
   * Lindera MorphToken 配列から構文情報を解析する。
   *
   * @param text - 文のテキスト
   * @param sentenceStart - 文書全体における文の開始オフセット
   * @param sentenceEnd - 文書全体における文の終了オフセット
   * @param tokens - 当該文に属する Lindera MorphToken 配列
   */
  analyze(
    text: string,
    sentenceStart: number,
    sentenceEnd: number,
    tokens?: readonly MorphToken[]
  ): SyntaxView | null {
    if (!this.parser || !text || text.trim().length === 0) return null
    if (!tokens || tokens.length === 0) return null

    try {
      // Lindera トークンを kuromoji 形式に変換
      const sentenceId = tokens[0]?.sentenceId
      if (!sentenceId) return null
      const kuromojiTokens = morphTokensToKuromoji(tokens, sentenceId)
      if (kuromojiTokens.length === 0) return null

      // sasara で係り受け解析
      const bunsetsuList = this.parser.parseSync(kuromojiTokens)
      if (!bunsetsuList || bunsetsuList.length === 0) return null

      // Bunsetsu ツリーから節構造を抽出
      const clauses = this.extractClauses(bunsetsuList, text, sentenceStart)
      // 条件・主語候補はテキストベースで抽出（SimpleSyntaxProvider と同一ロジック）
      const conditions = this.extractConditions(text, sentenceStart)
      const subjectCandidates = this.extractSubjectCandidates(text, sentenceStart, bunsetsuList)

      return {
        sentenceStart,
        sentenceEnd,
        clauses,
        conditions,
        subjectCandidates,
        providerId: this.id
      }
    } catch {
      // 解析失敗時は null を返し、呼び出し側にフォールバックさせる
      return null
    }
  }

  /**
   * Bunsetsu ツリーから節構造を抽出する。
   *
   * root（head === null）を持つ文節を主節とし、
   * それ以外を従属節または関係節として分類する。
   */
  private extractClauses(
    bunsetsuList: readonly Bunsetsu[],
    text: string,
    baseOffset: number
  ): ClauseInfo[] {
    const clauses: ClauseInfo[] = []

    // 各文節のテキスト内での位置を計算
    let currentPos = 0
    const positions: Array<{ start: number; end: number }> = []
    for (const b of bunsetsuList) {
      const idx = text.indexOf(b.surface, currentPos)
      const start = idx >= 0 ? idx : currentPos
      const end = start + b.surface.length
      positions.push({ start, end })
      currentPos = end
    }

    // root 文節を見つける
    const rootIndex = bunsetsuList.findIndex(b => b.head === null)

    for (let i = 0; i < bunsetsuList.length; i++) {
      const b = bunsetsuList[i]
      const pos = positions[i]

      // 連続する従属文節をまとめるため、単一文節ずつ追加
      const type = i === rootIndex ? 'main' as const
        : this.classifyBunsetsuType(b, bunsetsuList, rootIndex)

      clauses.push({
        start: baseOffset + pos.start,
        end: baseOffset + pos.end,
        text: b.surface,
        type
      })
    }

    return clauses
  }

  /** 文節の種類を判定する */
  private classifyBunsetsuType(
    bunsetsu: Bunsetsu,
    _all: readonly Bunsetsu[],
    _rootIndex: number
  ): ClauseInfo['type'] {
    const surface = bunsetsu.surface
    // 条件表現を含む文節は conditional
    for (const { pattern } of CONDITION_PATTERNS) {
      const re = new RegExp(pattern.source, pattern.flags)
      if (re.test(surface)) return 'conditional'
    }
    // 連体修飾（名詞に掛かる）は relative
    const headPos = bunsetsu.tokens[bunsetsu.tokens.length - 1]?.pos
    if (headPos === '助詞' && surface.endsWith('の')) return 'relative'
    // それ以外は subordinate
    return 'subordinate'
  }

  /** 条件表現を抽出する（SimpleSyntaxProvider と同一ロジック） */
  private extractConditions(text: string, baseOffset: number): ConditionInfo[] {
    const conditions: ConditionInfo[] = []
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

    // 包含関係の除外
    const filtered = conditions.filter((c, i) =>
      !conditions.some((other, j) =>
        j !== i &&
        other.kind === c.kind &&
        other.start <= c.start &&
        other.end >= c.end &&
        (other.end - other.start) > (c.end - c.start)
      )
    )

    return filtered.sort((a, b) => a.start - b.start || a.end - b.end)
  }

  /**
   * 主語候補を抽出する。
   * sasara の係り受け情報を使い、「は」「が」で係り先が root の文節を
   * 高信頼度の主語候補とする。
   */
  private extractSubjectCandidates(
    text: string,
    baseOffset: number,
    bunsetsuList: readonly Bunsetsu[]
  ): SubjectCandidate[] {
    const candidates: SubjectCandidate[] = []
    const seen = new Set<number>()
    const rootIndex = bunsetsuList.findIndex(b => b.head === null)

    // まず sasara の係り受け情報から主語候補を探す
    for (const b of bunsetsuList) {
      // root に直接係っている文節で、「は」または「が」を含むもの
      if (b.head === rootIndex && /[はが]/.test(b.surface)) {
        const idx = text.indexOf(b.surface)
        if (idx >= 0 && !seen.has(idx)) {
          seen.add(idx)
          candidates.push({
            start: baseOffset + idx,
            end: baseOffset + idx + b.surface.length,
            text: b.surface.replace(/[はが]$/, '').trim() || b.surface,
            confidence: b.confidence?.probability ?? 0.7
          })
        }
      }
    }

    // フォールバック: テキストベースの主語候補抽出
    if (candidates.length === 0) {
      const re = new RegExp(SUBJECT_MARKER.source, SUBJECT_MARKER.flags)
      let match: RegExpExecArray | null
      while ((match = re.exec(text)) !== null) {
        const markerPos = match.index
        let nounStart = markerPos
        while (nounStart > 0) {
          const prevChar = text[nounStart - 1]
          if (/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u30a0-\u30ff\u3040-\u309f]/.test(prevChar)) {
            nounStart--
          } else {
            break
          }
        }
        const nounText = text.slice(nounStart, markerPos)
        if (nounText.length >= 2 && !seen.has(nounStart)) {
          seen.add(nounStart)
          candidates.push({
            start: baseOffset + nounStart,
            end: baseOffset + markerPos,
            text: nounText,
            confidence: 0.5
          })
        }
      }
    }

    return candidates.sort((a, b) => a.start - b.start)
  }
}
