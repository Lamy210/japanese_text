import { describe, expect, test } from 'vitest'
import {
  DEFAULT_SEMANTIC_THRESHOLD,
  evaluateRewriteCandidate,
  surfaceSimilarity,
  type SemanticSimilarityEvaluator
} from '../../src/core/rewrite/evaluate'

describe('evaluateRewriteCandidate', () => {
  test('意味と保護要素を保つ候補は pass', () => {
    expect(evaluateRewriteCandidate('確認を実施する', '確認する').status).toBe('pass')
  })

  test('数値が欠落すると reject', () => {
    const result = evaluateRewriteCandidate('10件のエラーを修正する', 'エラーを修正する')
    expect(result.status).toBe('reject')
    expect(result.reasons.some((r) => r.includes('数値'))).toBe(true)
  })

  test('単位が欠落すると reject', () => {
    const result = evaluateRewriteCandidate('ファイルは10MBです', 'ファイルは10です')
    expect(result.status).toBe('reject')
    expect(result.reasons.some((r) => r.includes('単位'))).toBe(true)
  })

  test('日付・URL・コード・英字語の欠落を検出する', () => {
    const original = '2026年12月1日に https://example.com の `npm run dev` と API を確認する'
    const result = evaluateRewriteCandidate(original, '確認する')
    expect(result.status).toBe('reject')
    expect(result.reasons.some((r) => r.includes('日付'))).toBe(true)
    expect(result.reasons.some((r) => r.includes('URL'))).toBe(true)
    expect(result.reasons.some((r) => r.includes('インラインコード'))).toBe(true)
    expect(result.reasons.some((r) => r.includes('英字語'))).toBe(true)
  })

  test('否定表現が減ると reject', () => {
    const result = evaluateRewriteCandidate('この設定は変更できません', 'この設定は変更できます')
    expect(result.status).toBe('reject')
    expect(result.reasons.some((r) => r.includes('否定'))).toBe(true)
  })

  test('条件表現が減ると reject', () => {
    const result = evaluateRewriteCandidate('エラーが発生した場合は再試行する', 'エラーが発生したら再試行する')
    // 条件マーカー数は同じでも、削除されていれば検出する
    expect(evaluateRewriteCandidate('エラーが発生した場合は再試行する', '再試行する').status).toBe('reject')
    expect(result.status).toBe('pass')
  })

  test('義務・推奨・任意の区別が減ると reject', () => {
    expect(evaluateRewriteCandidate('この手順は必須です', 'この手順です').status).toBe('reject')
    expect(evaluateRewriteCandidate('使用は任意です', '使用できます').status).toBe('reject')
  })

  test('削除候補は warn として扱う', () => {
    const result = evaluateRewriteCandidate('同じ文が繰り返されています。', '')
    expect(result.status).toBe('warn')
    expect(result.reasons.length).toBe(1)
  })

  test('極端な長さ変化は warn', () => {
    const result = evaluateRewriteCandidate('この機能はユーザーが設定を変更するための画面です。', '画面です。')
    expect(result.status).toBe('warn')
  })

  test('保護要素をすべて保持すれば pass', () => {
    const original = '2026年12月1日に API の設定を確認してください'
    const candidate = '2026年12月1日に API の設定をご確認ください'
    expect(evaluateRewriteCandidate(original, candidate).status).toBe('pass')
  })

  test('全角数字から半角数字への変換は同じ数値として pass', () => {
    expect(evaluateRewriteCandidate('件数は１２３件です', '件数は123件です').status).toBe('pass')
    expect(evaluateRewriteCandidate('件数は１２３件です', '件数は124件です').status).toBe('reject')
  })

  test('推測・断定の表現が減ると reject', () => {
    const possible = evaluateRewriteCandidate('障害が発生する可能性があります', '障害が発生します')
    expect(possible.status).toBe('reject')
    expect(possible.reasons.some((r) => r.includes('推測・可能性'))).toBe(true)
    expect(possible.score).toBe(0)

    const certain = evaluateRewriteCandidate('必ず再起動してください', '再起動してください')
    expect(certain.status).toBe('reject')
    expect(certain.reasons.some((r) => r.includes('断定・確定'))).toBe(true)
  })

  test('主体・対象を示す表現が減ると reject', () => {
    const result = evaluateRewriteCandidate('担当者が利用者に対して説明する', '説明する')
    expect(result.status).toBe('reject')
    expect(result.reasons.some((r) => r.includes('主体・対象'))).toBe(true)
  })

  test('丁寧語の有無や長さの変化は warn として理由を返す', () => {
    const polite = evaluateRewriteCandidate('設定を確認します', '設定を確認する')
    expect(polite.status).toBe('warn')
    expect(polite.reasons.some((r) => r.includes('丁寧語'))).toBe(true)
    expect(polite.score).toBe(50)

    const length = evaluateRewriteCandidate('この機能はユーザーが設定を変更するための画面です。', '画面です。')
    expect(length.status).toBe('warn')
  })

  test('ルール別の削除理由を選べる', () => {
    const duplicate = evaluateRewriteCandidate('同じ文です。', '', { ruleId: 'style/duplicate-sentence' })
    expect(duplicate.status).toBe('warn')
    expect(duplicate.reasons[0]).toContain('重複した文の削除候補')

    const redundancy = evaluateRewriteCandidate('冗長な表現です。', '', { ruleId: 'wording/redundancy' })
    expect(redundancy.reasons[0]).toContain('冗長な表現の削除候補')

    const generic = evaluateRewriteCandidate('文です。', '')
    expect(generic.reasons[0]).toContain('文全体を削除')
  })

  test('評価根拠を checks に記録し、評価器なしでは意味評価を skipped にする', () => {
    const result = evaluateRewriteCandidate('確認を実施する', '確認する')
    expect(result.status).toBe('pass')
    expect(result.checks.find((check) => check.id === 'protected:数値')?.status).toBe('pass')
    expect(result.checks.find((check) => check.id === 'logic:negation')?.status).toBe('pass')
    const semantic = result.checks.find((check) => check.id === 'semantic:similarity')
    expect(semantic?.status).toBe('skipped')
    expect(semantic?.detail).toContain('任意の意味評価器は未設定')
    expect(semantic?.detail).toContain('表層類似度')
  })

  test('表層類似度は決定的で 0..1 に収まり、同一文字列で 1 になる', () => {
    expect(surfaceSimilarity('確認を実施する', '確認を実施する')).toBe(1)
    expect(surfaceSimilarity('確認を実施する', '確認する')).toBeCloseTo(
      surfaceSimilarity('確認する', '確認を実施する'),
      10
    )
    const similarity = surfaceSimilarity('設定を変更します', '構成を修正します')
    expect(similarity).toBeGreaterThanOrEqual(0)
    expect(similarity).toBeLessThanOrEqual(1)
    expect(surfaceSimilarity('', '')).toBe(1)
    expect(surfaceSimilarity('あ', 'い')).toBe(0)
  })

  test('意味評価器が高い類似度を返すと pass の根拠になる', () => {
    const evaluator: SemanticSimilarityEvaluator = {
      evaluate: () => ({ score: 0.92, modelId: 'test-embed', license: 'MIT' })
    }
    const result = evaluateRewriteCandidate('確認を実施する', '確認する', { semanticEvaluator: evaluator })
    expect(result.status).toBe('pass')
    expect(result.score).toBe(100)
    const semantic = result.checks.find((check) => check.id === 'semantic:similarity')
    expect(semantic?.status).toBe('pass')
    expect(semantic?.detail).toContain('0.920')
    expect(semantic?.detail).toContain('test-embed / MIT')
  })

  test('意味評価器の低い類似度は warn にし、しきい値で調整できる', () => {
    const evaluator: SemanticSimilarityEvaluator = {
      evaluate: () => ({ score: 0.3, modelId: 'test-embed', license: 'MIT' })
    }
    const result = evaluateRewriteCandidate('設定を変更します', '構成を修正します', {
      semanticEvaluator: evaluator
    })
    expect(DEFAULT_SEMANTIC_THRESHOLD).toBe(0.6)
    expect(result.status).toBe('warn')
    expect(result.score).toBe(50)
    expect(result.reasons.some((reason) => reason.includes('意味類似度が低い'))).toBe(true)
    expect(result.checks.find((check) => check.id === 'semantic:similarity')?.status).toBe('warn')

    const strict = evaluateRewriteCandidate('設定を変更します', '構成を修正します', {
      semanticEvaluator: { evaluate: () => ({ score: 0.7, modelId: 'test-embed', license: 'MIT' }) },
      semanticThreshold: 0.8
    })
    expect(strict.status).toBe('warn')

    const lenient = evaluateRewriteCandidate('設定を変更します', '構成を修正します', {
      semanticEvaluator: { evaluate: () => ({ score: 0.3, modelId: 'test-embed', license: 'MIT' }) },
      semanticThreshold: 0.2
    })
    expect(lenient.status).toBe('pass')
  })

  test('意味評価器の失敗・不正な結果はルール評価のみで判定する', () => {
    const throwing: SemanticSimilarityEvaluator = {
      evaluate: () => { throw new Error('model unavailable') }
    }
    const fallback = evaluateRewriteCandidate('確認を実施する', '確認する', { semanticEvaluator: throwing })
    expect(fallback.status).toBe('pass')
    expect(fallback.score).toBe(100)
    const thrownCheck = fallback.checks.find((check) => check.id === 'semantic:similarity')
    expect(thrownCheck?.status).toBe('skipped')
    expect(thrownCheck?.detail).toContain('model unavailable')

    const invalidResults = [
      { score: Number.NaN, modelId: 'm', license: 'MIT' },
      { score: 1.5, modelId: 'm', license: 'MIT' },
      { score: -0.1, modelId: 'm', license: 'MIT' },
      { score: 0.9, modelId: ' ', license: 'MIT' },
      { score: 0.9, modelId: 'm', license: '' }
    ]
    for (const value of invalidResults) {
      const result = evaluateRewriteCandidate('確認を実施する', '確認する', {
        semanticEvaluator: { evaluate: () => value }
      })
      expect(result.status).toBe('pass')
      expect(result.checks.find((check) => check.id === 'semantic:similarity')?.status).toBe('skipped')
      expect(result.checks.find((check) => check.id === 'semantic:similarity')?.detail).toContain('不正')
    }
  })

  test('意味評価器の高スコアでも保護要素の欠落は reject のままにする', () => {
    let calls = 0
    const evaluator: SemanticSimilarityEvaluator = {
      evaluate: () => {
        calls++
        return { score: 1, modelId: 'test-embed', license: 'MIT' }
      }
    }
    const result = evaluateRewriteCandidate('10件のエラーを修正する', 'エラーを修正する', {
      semanticEvaluator: evaluator
    })
    expect(result.status).toBe('reject')
    expect(result.score).toBe(0)
    expect(calls).toBe(0)
    expect(result.checks.find((check) => check.id === 'semantic:similarity')?.status).toBe('skipped')
  })

  test('削除候補では意味評価器を呼ばず、削除理由を checks に残す', () => {
    let calls = 0
    const evaluator: SemanticSimilarityEvaluator = {
      evaluate: () => {
        calls++
        return { score: 1, modelId: 'test-embed', license: 'MIT' }
      }
    }
    const result = evaluateRewriteCandidate('同じ文です。', '', {
      ruleId: 'style/duplicate-sentence',
      semanticEvaluator: evaluator
    })
    expect(result.status).toBe('warn')
    expect(calls).toBe(0)
    expect(result.checks.find((check) => check.id === 'deletion')?.detail).toContain('重複した文の削除候補')
    expect(result.checks.find((check) => check.id === 'semantic:similarity')?.status).toBe('skipped')
  })
})
