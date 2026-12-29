# optimize-analysis-performance

## 背景
ブラウザ内で fast/deep/idle の3層解析と Worker を動かす。既存ベンチは合成データに対する自前ルールの CPU 時間のみを測る。

## 現状の課題
- 複雑性スコアが Gutter と Dashboard で二重に計算される。
- 入力中の解析と UI 描画の実ブラウザ p95 が継続計測されていない。
- 大規模文書での INP・Worker 転送・メモリ上限の検証が限定的。

## 目的
入力体験を損なわずに高度解析を追加できる性能基盤を作る。

## スコープ
- 共有計算キャッシュ（複雑性・トークン・Snapshot）
- Worker Pool / キャンセル / タイムアウト / 増分解析
- ブラウザ実測ベンチと回帰監視

## 非スコープ
- クラウド推論による高速化

## 機能要件
- 同一テキスト・同一リビジョンの解析を再利用する。
- 古い結果を破棄し、新しいリビジョンだけを反映する。
- 解析失敗時は軽量ルールへフォールバックする。

## 非機能要件
- 入力操作への追加遅延 p95 50ms 未満を目標（実測で見直す）。
- 初期バンドルサイズを増やさない。

## アーキテクチャ
`src/core/metrics/*` の計算を共有し、`src/state/*-controller.ts` と `src/worker/*` でキャッシュ・リビジョン管理。

## OSS選定
既存 Vite/CodeMirror/Worker を活用。

## UI仕様
解析中状態はヘッダーの NLP チップ等で既存表示を利用。

## データ構造
`AnalysisCacheKey { revision, configHash, providerVersion }`。

## 障害モード
タイムアウト・Worker例外・メモリ超過時は診断を古いまま表示せず、利用不可を明示。

## セキュリティ
ローカル処理のみ。

## テスト計画
リビジョンゲート、キャンセル、障害フォールバック、負荷ベンチ、E2E入力遅延。

## 受入条件
- 同一入力で計算が重複しない。
- 性能目標を満たすか、未達理由と代替案が記録されている。

## 実装タスク
- [x] 複雑性計算の共有化（`src/state/complexity-analysis.ts` でガターとダッシュボードの計算を共有）
- [x] ブラウザ計測ベンチ（`bun run bench:browser` / `e2e/browser-latency.spec.ts`。入力→次フレームと fast tier 診断反映の p50/p95 をローカル計測）
- [x] Worker キャンセル・上限の強化（`cancel` メッセージと `RevisionGate.cancel` で古い interactive revision を破棄。本文 100万文字・3 tier 上限をメインスレッドのプリフライトと Worker 双方で検証し、10 秒 watchdog で無応答時は診断を利用不可にして Worker 再生成）

## 依存関係
`integrate-japanese-linguistic-providers`。

## ロールバック
キャッシュ・Worker変更をフラグで無効化し現行経路へ戻す。
