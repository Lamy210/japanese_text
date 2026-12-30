import { describe, expect, test } from 'vitest'
import { analyzeCognitiveLoad, cognitiveLoadLevelLabel, levelOf, clamp } from '../../../src/core/metrics/cognitive-load'
import { scoreSentenceComplexity } from '../../../src/core/metrics/sentence-complexity'
import type { Diagnostic } from '../../../src/core/types'

function diag(ruleId: string, line = 1): Diagnostic {
  return {
    id: `${ruleId}@0-1`,
    ruleId,
    severity: 'info',
    message: 'test',
    start: 0,
    end: 1,
    line,
    column: 1,
    fixKind: 'none',
    source: 'core'
  }
}

describe('analyzeCognitiveLoad', () => {
  test('空の入力では8次元すべて0で低レベル', () => {
    const result = analyzeCognitiveLoad({ text: '', sentences: [], diagnostics: [] })
    expect(result.dimensions).toHaveLength(8)
    expect(result.dimensions.map((d) => d.id)).toEqual([
      'vocabulary', 'grammar', 'syntax', 'memory-reference',
      'information-density', 'logic', 'context', 'visual'
    ])
    expect(result.dimensions.every((d) => d.score === 0 && d.level === 'low')).toBe(true)
    expect(result.averageScore).toBe(0)
  })

  test('短く単純な文では構文負荷が低い', () => {
    const text = '完了した。'
    const result = analyzeCognitiveLoad({
      text,
      sentences: scoreSentenceComplexity(text),
      diagnostics: []
    })
    const syntax = result.dimensions.find((d) => d.id === 'syntax')!
    expect(syntax.score).toBeLessThan(30)
    expect(syntax.level).toBe('low')
  })

  test('複雑で長い文は構文負荷と情報密度を上げる', () => {
    const text = 'システムの状態を確認したうえで、設定ファイルを更新し、テストを実行してから、結果を関係者に共有します。'
    const result = analyzeCognitiveLoad({
      text,
      sentences: scoreSentenceComplexity(text),
      diagnostics: []
    })
    expect(result.dimensions.find((d) => d.id === 'syntax')!.score).toBeGreaterThan(0)
    expect(result.dimensions.find((d) => d.id === 'information-density')!.score).toBeGreaterThan(0)
    expect(result.dimensions.find((d) => d.id === 'syntax')!.drivers.length).toBeGreaterThan(0)
  })

  test('診断は対応する次元に加点され、ドライバーに理由が残る', () => {
    const result = analyzeCognitiveLoad({
      text: '上記の設定を確認します。',
      sentences: scoreSentenceComplexity('上記の設定を確認します。'),
      diagnostics: [diag('style/unresolved-reference', 3), diag('style/unresolved-reference', 4)]
    })
    const memory = result.dimensions.find((d) => d.id === 'memory-reference')!
    expect(memory.score).toBeGreaterThanOrEqual(18)
    expect(memory.drivers.some((d) => d.detail.includes('style/unresolved-reference') && d.detail.includes('×2'))).toBe(true)
    const context = result.dimensions.find((d) => d.id === 'context')!
    expect(context.score).toBeGreaterThan(0)
  })

  test('Markdown診断は視覚負荷に加算される', () => {
    const result = analyzeCognitiveLoad({
      text: '# 見出し',
      sentences: [],
      diagnostics: [diag('markdown/heading-order'), diag('markdown/unclosed-code-fence')]
    })
    expect(result.dimensions.find((d) => d.id === 'visual')!.score).toBe(10)
  })

  test('常用漢字外の漢字と長いカタカナ語は語彙負荷に反映される', () => {
    const text = '髙橋さんのコミュニケーションを確認します。'
    const result = analyzeCognitiveLoad({
      text,
      sentences: scoreSentenceComplexity(text),
      diagnostics: []
    })
    const vocab = result.dimensions.find((d) => d.id === 'vocabulary')!
    expect(vocab.drivers.some((d) => d.label.includes('常用漢字外'))).toBe(true)
    expect(vocab.drivers.some((d) => d.label.includes('カタカナ'))).toBe(true)
  })

  test('コードブロック内の語彙は負荷に数えない', () => {
    const text = '```\n髙橋コミュニケーション髙橋\n```\n確認します。'
    const result = analyzeCognitiveLoad({
      text,
      sentences: [],
      diagnostics: []
    })
    expect(result.dimensions.find((d) => d.id === 'vocabulary')!.score).toBe(0)
  })

  test('指示語が多いと記憶・参照負荷と文脈負荷が上がる', () => {
    const text = 'これを見て、それを使い、あれを確認し、この設定とその値を比べる。'
    const result = analyzeCognitiveLoad({
      text,
      sentences: scoreSentenceComplexity(text),
      diagnostics: []
    })
    expect(result.dimensions.find((d) => d.id === 'memory-reference')!.drivers.some((d) => d.label.includes('指示語'))).toBe(true)
    expect(result.dimensions.find((d) => d.id === 'context')!.score).toBeGreaterThan(0)
  })

  test('スコアは0〜100に収まり、レベルと日本語ラベルが対応する', () => {
    const many = Array.from({ length: 20 }, () => diag('style/nested-clause'))
    const result = analyzeCognitiveLoad({ text: '', sentences: [], diagnostics: many })
    for (const d of result.dimensions) {
      expect(d.score).toBeGreaterThanOrEqual(0)
      expect(d.score).toBeLessThanOrEqual(100)
      expect(['low', 'medium', 'high']).toContain(d.level)
    }
    expect(cognitiveLoadLevelLabel('low')).toBe('低')
    expect(cognitiveLoadLevelLabel('medium')).toBe('中')
    expect(cognitiveLoadLevelLabel('high')).toBe('高')
  })

  test('topDimensions は点数の高い順の3件', () => {
    const result = analyzeCognitiveLoad({
      text: '',
      sentences: [],
      diagnostics: [diag('markdown/heading-order'), diag('markdown/heading-order')]
    })
    expect(result.topDimensions).toHaveLength(3)
    expect(result.topDimensions[0]!.id).toBe('visual')
    expect(result.topDimensions[0]!.score).toBeGreaterThanOrEqual(result.topDimensions[1]!.score)
  })

  test('未知ルールIDの診断は黙ってスキップされ、スコアに影響しない', () => {
    const result = analyzeCognitiveLoad({
      text: '',
      sentences: [],
      diagnostics: [
        diag('unknown/rule-that-does-not-exist'),
        diag('another/fake-rule'),
        diag('style/nested-clause')
      ]
    })
    // 未知ルール2件は無視され、既知ルール1件のみ加点される
    const grammar = result.dimensions.find((d) => d.id === 'grammar')!
    expect(grammar.score).toBe(8) // nested-clause の grammar weight = 8 × 1
    // 全次元の合計が既知ルールの寄与のみであることを確認
    const totalPoints = result.dimensions.reduce((sum, d) => sum + d.score, 0)
    expect(totalPoints).toBeLessThan(50) // 未知ルールが加点されていない
  })

  test('レベル境界値: 29はlow、30はmedium、59はmedium、60はhigh', () => {
    // levelOf() の閾値ちょうどを直接検証
    expect(levelOf(0)).toBe('low')
    expect(levelOf(29)).toBe('low')
    expect(levelOf(30)).toBe('medium')
    expect(levelOf(59)).toBe('medium')
    expect(levelOf(60)).toBe('high')
    expect(levelOf(100)).toBe('high')
  })

  test('clamp は 0〜100 に丸め、四捨五入する', () => {
    expect(clamp(-10)).toBe(0)
    expect(clamp(0)).toBe(0)
    expect(clamp(50.4)).toBe(50)
    expect(clamp(50.5)).toBe(51)
    expect(clamp(100)).toBe(100)
    expect(clamp(200)).toBe(100)
  })

  test('語彙負荷の上限キャップ: 常用漢字外は30点、長いカタカナ語は20点まで', () => {
    // 大量の常用漢字外と長いカタカナ語を含むテキスト
    // 髙(非常用)×50文字 + カタカナ6文字語×10個
    const nonJoyoChars = '髙'.repeat(50)
    const longKatakana = 'コミュニケーション'.repeat(10) // 7文字×10
    const text = `${nonJoyoChars}${longKatakana}`
    const result = analyzeCognitiveLoad({ text, sentences: [], diagnostics: [] })
    const vocab = result.dimensions.find((d) => d.id === 'vocabulary')!

    // 常用漢字外のドライバーが存在し、points が30以下にキャップされている
    const nonJoyoDriver = vocab.drivers.find((d) => d.label.includes('常用漢字外'))
    expect(nonJoyoDriver).toBeDefined()
    expect(nonJoyoDriver!.points).toBeLessThanOrEqual(30)

    // カタカナ語のドライバーが存在し、points が20以下にキャップされている
    const katakanaDriver = vocab.drivers.find((d) => d.label.includes('カタカナ'))
    expect(katakanaDriver).toBeDefined()
    expect(katakanaDriver!.points).toBeLessThanOrEqual(20)
  })

  test('~~~ フェンスとインラインコード内の語彙も除外される', () => {
    // ~~~ フェンス
    const tildeFence = '~~~\n髙橋コミュニケーション\n~~~\n確認します。'
    const resultTilde = analyzeCognitiveLoad({ text: tildeFence, sentences: [], diagnostics: [] })
    expect(resultTilde.dimensions.find((d) => d.id === 'vocabulary')!.score).toBe(0)

    // インラインコード
    const inlineCode = 'これは`髙橋コミュニケーション`を確認する文です。'
    const resultInline = analyzeCognitiveLoad({ text: inlineCode, sentences: [], diagnostics: [] })
    expect(resultInline.dimensions.find((d) => d.id === 'vocabulary')!.score).toBe(0)
  })

  test('指示語が3回以下なら記憶・参照負荷に加点されない', () => {
    // 指示語3回（閾値未満）
    const text = 'これを見て、それを使い、あれを確認する。'
    const result = analyzeCognitiveLoad({
      text,
      sentences: scoreSentenceComplexity(text),
      diagnostics: []
    })
    const memory = result.dimensions.find((d) => d.id === 'memory-reference')!
    // 指示語由来のドライバーがないことを確認
    const demonstrativeDriver = memory.drivers.find((d) => d.label.includes('指示語'))
    expect(demonstrativeDriver).toBeUndefined()
  })

  test('drivers は points 降順にソートされている', () => {
    // 複数のドライバーが同一次元に加点されるケース
    const text = '髙橋さんのコミュニケーションを確認します。' // vocabulary: nonJoyo + katakana
    const result = analyzeCognitiveLoad({
      text,
      sentences: scoreSentenceComplexity(text),
      diagnostics: [
        diag('style/excessive-abbreviation'), // vocabulary: 8
        diag('wording/terminology') // vocabulary: 3
      ]
    })
    const vocab = result.dimensions.find((d) => d.id === 'vocabulary')!
    // ドライバーが2件以上ある場合、降順であることを確認
    if (vocab.drivers.length >= 2) {
      for (let i = 1; i < vocab.drivers.length; i++) {
        expect(vocab.drivers[i - 1]!.points).toBeGreaterThanOrEqual(vocab.drivers[i]!.points)
      }
    }
    // drivers が空でないことを確認
    expect(vocab.drivers.length).toBeGreaterThan(0)
  })
})
