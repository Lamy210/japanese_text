import { describe, expect, test } from 'vitest'
import { evaluateRewriteCandidate } from '../../src/core/rewrite/evaluate'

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
})
