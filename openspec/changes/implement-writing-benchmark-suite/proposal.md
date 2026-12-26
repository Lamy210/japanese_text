# implement-writing-benchmark-suite

## 背景
`tests/corpus/*` に exact-span 評価と合成品質データ、`scripts/benchmark-analysis.ts` に性能ベースラインがある。導出改善を継続比較するには、評価手順と結果記録を体系化する必要がある。

## 現状の課題
- 検出精度・誤検知・性能・意味保持の結果がテスト内に分散し、実文書での精度と合成コーパス精度が混同されやすい。
- 改善前後の比較手順が毎回属人的になる。

## 目的
検出・言い換え・認知負荷・性能を一貫した指標で測定し、ベースラインと回帰を追跡する。

## スコープ
- ルール単体・exact-span コーパス・正常文負例・性能ベンチの実行手順
- 結果サマリの Markdown/JSON 出力
- 実文書評価のための匿名化・同意手順（将来）

## 非スコープ
- 合成コーパスのスコアを実世界精度と主張すること
- 共有 CI ハードウェアでの厳しい性能ゲート

## 機能要件
- 各実行で Precision/Recall/F1、false positive、範囲一致、p50/p95/p99、診断件数を記録する。
- 変更前後で同一コマンド・同一データを使う。
- 実測値と推測値を分離する。

## 非機能要件
- ベンチはローカルで再現可能。CI は回帰テストとして高性能を要求しない。

## アーキテクチャ
既存 `tests/corpus/scorer.ts` / `quality-summary.ts` / `scripts/benchmark-analysis.ts` を拡張し、`docs/research/benchmark-results.md` に実行記録を残す。

## OSS選定
既存 vitest/Playwright/Bun で十分。評価データはオープンライセンスのもののみ（SNOW T15等は評価専用）。

## UI仕様
必要に応じ開発用レポートページ。製品 UI には出さない。

## データ構造
`BenchmarkRun { commit, date, environment, corpusHash, metrics, latency }`。

## 障害モード
コーパス欠落・不正ラベルは即失敗。性能は環境差を注記。

## セキュリティ
実文書データはローカル保持・匿名化。外部送信しない。

## テスト計画
scorer の単体テスト、corpus 整合性テスト、benchmark smoke、結果ドキュメントの更新確認。

## 受入条件
- 変更ごとにベースライン比較を再現できる。
- 実測と推測の区別が記録されている。

## 実装タスク
- [x] 既存 corpus/scorer と bench:analysis の確認
- [x] scorer に F1 を追加
- [x] 品質サマリの JSON 出力スクリプト（`bun run bench:quality -- --json`、Markdown は `bun run bench:quality`）
- [x] 正常文負例コーパスの拡充（`tests/corpus/normal-text-v1.json` 32件、0診断を回帰確認）
- [x] 実行記録テンプレート（`docs/research/benchmark-run-template.md`）

## 依存関係
なし（既存テスト基盤を利用）。

## ロールバック
ドキュメントと補助スクリプトのみで製品コードに影響しない。
