/**
 * NLP (形態素解析) の状態を表す型と表示ラベル。
 *
 * SettingsDialog と Header の両方で同じ表記を使うため、
 * 状態の値と日本語ラベルをここに集約する。
 */

export type NlpStatus = 'idle' | 'analyzing' | 'ready' | 'error'

export const NLP_STATUS_LABELS: Record<NlpStatus, string> = {
  idle: '待機中',
  analyzing: '解析中',
  ready: '準備完了',
  error: 'エラー (辞書の読み込みに失敗した可能性があります)'
}
