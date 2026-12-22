/**
 * 列挙→箇条書き Provider のユニットテスト
 *
 * 形態素トークン列から安全な列挙だけを検出し、
 * 「以下 + 述語 + 箇条書き」へ書き換える候補を検証する。
 */

import { describe, expect, test } from 'vitest'
import {
  findEnumerationCandidates,
  ENUMERATION_RULE_ID
} from '../../src/core/nlp/enumeration-provider'
import type { MorphToken } from '../../src/core/nlp/types'
import { collectSafeFixes } from '../../src/core/formatter/formatter'
import type { Diagnostic } from '../../src/core/types'

function makeToken(
  overrides: Partial<MorphToken> & Pick<MorphToken, 'surface' | 'startUtf16' | 'endUtf16'>
): MorphToken {
  return Object.freeze({
    lemma: null,
    reading: null,
    pos: 'noun' as const,
    posDetails: Object.freeze([]),
    conjugationType: null,
    conjugationForm: null,
    isUnknown: false,
    regionId: 'test-region',
    sentenceId: 's1',
    originalFeatures: Object.freeze([]),
    ...overrides
  })
}

/**
 * text と [(surface, pos, overrides?)] から連続トークン列を作る。
 * surface の連結が text と一致することを検査し、オフセットのズレを防ぐ。
 */
function tokenize(
  text: string,
  specs: Array<[string, MorphToken['pos'], Partial<MorphToken>?]>
): MorphToken[] {
  let offset = 0
  const tokens = specs.map(([surface, pos, overrides]) => {
    if (text.slice(offset, offset + surface.length) !== surface) {
      throw new Error(`token ${surface} is not at offset ${offset}`)
    }
    const token = makeToken({
      surface,
      pos,
      startUtf16: offset,
      endUtf16: offset + surface.length,
      ...overrides
    })
    offset += surface.length
    return token
  })
  if (offset !== text.length) throw new Error(`tokens cover ${offset} of ${text.length} chars`)
  return tokens
}

function toDiagnostic(raw: ReturnType<typeof findEnumerationCandidates>[number]): Diagnostic {
  return {
    id: raw.id,
    ruleId: ENUMERATION_RULE_ID,
    severity: raw.severity ?? 'info',
    message: raw.message,
    start: raw.start,
    end: raw.end,
    line: 1,
    column: raw.start + 1,
    fixKind: raw.fixKind ?? 'none',
    replacement: raw.replacement,
    alternatives: raw.alternatives,
    source: 'core'
  }
}

describe('findEnumerationCandidates', () => {
  test('名詞の列挙を「以下 + 箇条書き」に変換する', () => {
    const text = '東京、大阪、名古屋を訪問した。'
    const tokens = tokenize(text, [
      ['東京', 'noun'],
      ['、', 'symbol'],
      ['大阪', 'noun'],
      ['、', 'symbol'],
      ['名古屋', 'noun'],
      ['を', 'particle'],
      ['訪問', 'noun'],
      ['した', 'verb'],
      ['。', 'symbol']
    ])
    const diagnostics = findEnumerationCandidates(tokens, text)
    expect(diagnostics).toHaveLength(1)
    const d = diagnostics[0]!
    expect(d.start).toBe(0)
    expect(d.end).toBe(text.length)
    expect(d.fixKind).toBe('suggestion')
    expect(d.severity).toBe('info')
    expect(d.replacement).toBe('以下を訪問した。\n- 東京\n- 大阪\n- 名古屋')
  })

  test('「など」を含めて列挙をまとめる', () => {
    const text = 'りんご、みかん、バナナなどがあります。'
    const tokens = tokenize(text, [
      ['りんご', 'noun'],
      ['、', 'symbol'],
      ['みかん', 'noun'],
      ['、', 'symbol'],
      ['バナナ', 'noun'],
      ['など', 'noun'],
      ['が', 'particle'],
      ['あり', 'verb'],
      ['ます', 'auxiliary'],
      ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(tokens, text)[0]?.replacement)
      .toBe('以下があります。\n- りんご\n- みかん\n- バナナ')
  })

  test('「の」を含む名詞句や「および」区切りも扱える', () => {
    const text = '東京都の港区、大阪府の北区、および名古屋市の中区を訪れた。'
    const tokens = tokenize(text, [
      ['東京都', 'noun'],
      ['の', 'particle'],
      ['港区', 'noun'],
      ['、', 'symbol'],
      ['大阪府', 'noun'],
      ['の', 'particle'],
      ['北区', 'noun'],
      ['、', 'symbol'],
      ['および', 'conjunction'],
      ['名古屋市', 'noun'],
      ['の', 'particle'],
      ['中区', 'noun'],
      ['を', 'particle'],
      ['訪れ', 'verb'],
      ['た', 'auxiliary'],
      ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(tokens, text)[0]?.replacement)
      .toBe('以下を訪れた。\n- 東京都の港区\n- 大阪府の北区\n- 名古屋市の中区')
  })

  test('項目が2つ以下では提案しない', () => {
    const text = '東京、大阪を訪問した。'
    const tokens = tokenize(text, [
      ['東京', 'noun'],
      ['、', 'symbol'],
      ['大阪', 'noun'],
      ['を', 'particle'],
      ['訪問', 'noun'],
      ['した', 'verb'],
      ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(tokens, text)).toEqual([])
  })

  test('動詞・助詞を含む節の列挙は対象外', () => {
    const text = '要件を整理し、優先度を決め、担当者を割り当てた。'
    const tokens = tokenize(text, [
      ['要件', 'noun'],
      ['を', 'particle'],
      ['整理', 'noun'],
      ['し', 'verb'],
      ['、', 'symbol'],
      ['優先度', 'noun'],
      ['を', 'particle'],
      ['決め', 'verb'],
      ['、', 'symbol'],
      ['担当者', 'noun'],
      ['を', 'particle'],
      ['割り当て', 'verb'],
      ['た', 'auxiliary'],
      ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(tokens, text)).toEqual([])
  })

  test('「に」は対象を示す述語のときだけ許可する', () => {
    const timeText = '入力時、保存時、起動時に動作します。'
    const timeTokens = tokenize(timeText, [
      ['入力', 'noun'], ['時', 'noun'], ['、', 'symbol'],
      ['保存', 'noun'], ['時', 'noun'], ['、', 'symbol'],
      ['起動', 'noun'], ['時', 'noun'],
      ['に', 'particle'], ['動作', 'noun'], ['し', 'verb'], ['ます', 'auxiliary'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(timeTokens, timeText)).toEqual([])

    const targetText = '設定値、上限値、下限値に注意してください。'
    const targetTokens = tokenize(targetText, [
      ['設定値', 'noun'], ['、', 'symbol'],
      ['上限値', 'noun'], ['、', 'symbol'],
      ['下限値', 'noun'],
      ['に', 'particle'], ['注意', 'noun'], ['し', 'verb'], ['て', 'particle'],
      ['ください', 'auxiliary'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(targetTokens, targetText)[0]?.replacement)
      .toBe('以下に注意してください。\n- 設定値\n- 上限値\n- 下限値')
  })

  test('括弧の内側の列挙は対象外', () => {
    const text = '（東京、大阪、名古屋）を確認した。'
    const tokens = tokenize(text, [
      ['（', 'symbol'],
      ['東京', 'noun'], ['、', 'symbol'],
      ['大阪', 'noun'], ['、', 'symbol'],
      ['名古屋', 'noun'],
      ['）', 'symbol'],
      ['を', 'particle'], ['確認', 'noun'], ['した', 'verb'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(tokens, text)).toEqual([])
  })

  test('「という」が続く場合は対象外、「と比較」は許可する', () => {
    const namedText = '赤、青、黄という3色がある。'
    const namedTokens = tokenize(namedText, [
      ['赤', 'noun'], ['、', 'symbol'],
      ['青', 'noun'], ['、', 'symbol'],
      ['黄', 'noun'],
      ['と', 'particle'], ['いう', 'verb'], ['3', 'noun'], ['色', 'noun'],
      ['が', 'particle'], ['ある', 'verb'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(namedTokens, namedText)).toEqual([])

    const compareText = '赤、青、黄色と比較した。'
    const compareTokens = tokenize(compareText, [
      ['赤', 'noun'], ['、', 'symbol'],
      ['青', 'noun'], ['、', 'symbol'],
      ['黄色', 'noun'],
      ['と', 'particle'], ['比較', 'noun'], ['した', 'verb'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(compareTokens, compareText)[0]?.replacement)
      .toBe('以下と比較した。\n- 赤\n- 青\n- 黄色')
  })

  test('述語が続かない・残りが長すぎる場合は対象外', () => {
    const shortText = '東京、大阪、名古屋。'
    const shortTokens = tokenize(shortText, [
      ['東京', 'noun'], ['、', 'symbol'],
      ['大阪', 'noun'], ['、', 'symbol'],
      ['名古屋', 'noun'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(shortTokens, shortText)).toEqual([])

    const longText = '東京、大阪、名古屋を訪問したことについて、詳しい説明をこの文書の後半の付録にまとめて書く。'
    const longTokens = tokenize(longText, [
      ['東京', 'noun'], ['、', 'symbol'],
      ['大阪', 'noun'], ['、', 'symbol'],
      ['名古屋', 'noun'], ['を', 'particle'], ['訪問', 'noun'], ['した', 'verb'],
      ['こと', 'noun'], ['に', 'particle'], ['つい', 'verb'], ['て', 'particle'],
      ['、', 'symbol'],
      ['詳しい', 'adjective'], ['説明', 'noun'], ['を', 'particle'],
      ['この', 'noun'], ['文書', 'noun'], ['の', 'particle'], ['後半', 'noun'], ['の', 'particle'],
      ['付録', 'noun'], ['に', 'particle'], ['まとめ', 'verb'], ['て', 'particle'],
      ['書く', 'verb'], ['。', 'symbol']
    ])
    expect(findEnumerationCandidates(longTokens, longText)).toEqual([])
  })

  test('文ごとに検出し、IDは決定的で一意', () => {
    const text = '東京、大阪、名古屋を訪問した。\n赤、青、黄色を見た。'
    const firstEnd = text.indexOf('\n') + 1
    const tokens = [
      ...tokenize(text.slice(0, firstEnd), [
        ['東京', 'noun'], ['、', 'symbol'], ['大阪', 'noun'], ['、', 'symbol'],
        ['名古屋', 'noun'], ['を', 'particle'], ['訪問', 'noun'], ['した', 'verb'],
        ['。', 'symbol'], ['\n', 'symbol']
      ]),
      ...tokenize(text.slice(firstEnd), [
        ['赤', 'noun'], ['、', 'symbol'], ['青', 'noun'], ['、', 'symbol'],
        ['黄色', 'noun'], ['を', 'particle'], ['見', 'verb'], ['た', 'auxiliary'], ['。', 'symbol']
      ]).map((token) => makeToken({
        ...token,
        startUtf16: token.startUtf16 + firstEnd,
        endUtf16: token.endUtf16 + firstEnd,
        sentenceId: 's2'
      }))
    ]
    const diagnostics = findEnumerationCandidates(tokens, text)
    expect(diagnostics).toHaveLength(2)
    expect(diagnostics[0]!.start).toBe(0)
    expect(diagnostics[1]!.start).toBe(firstEnd)
    // 元の改行が残るため、箇条書きの後に余分な改行は足さない
    expect(diagnostics[0]!.replacement).toBe('以下を訪問した。\n- 東京\n- 大阪\n- 名古屋')
    expect(diagnostics[1]!.replacement).toBe('以下を見た。\n- 赤\n- 青\n- 黄色')
    expect(diagnostics[0]!.id).not.toBe(diagnostics[1]!.id)
    expect(findEnumerationCandidates(tokens, text)).toEqual(diagnostics)
  })

  test('必ず Suggestion であり Safe Fix にはならない', () => {
    const text = '東京、大阪、名古屋を訪問した。'
    const tokens = tokenize(text, [
      ['東京', 'noun'], ['、', 'symbol'], ['大阪', 'noun'], ['、', 'symbol'],
      ['名古屋', 'noun'], ['を', 'particle'], ['訪問', 'noun'], ['した', 'verb'], ['。', 'symbol']
    ])
    const diagnostic = toDiagnostic(findEnumerationCandidates(tokens, text)[0]!)
    expect(diagnostic.ruleId).toBe(ENUMERATION_RULE_ID)
    expect(diagnostic.fixKind).toBe('suggestion')
    expect(collectSafeFixes([diagnostic])).toEqual([])
  })
})
