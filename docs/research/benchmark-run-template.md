# ベンチマーク実行記録テンプレート

変更前後で同じコマンド・同じコーパスを使い、実測値と推測値を分けて記録する。合成コーパスのスコアを実文書の精度として扱わない。

## 1. 実行情報

- 実行日時:
- commit: `<git rev-parse --short HEAD>`
- 環境: `<OS / CPU / Bun または Node のバージョン>`
- 変更内容の要約:

## 2. 再現コマンド

```sh
bun run bench:quality           # Markdown サマリ
bun run bench:quality -- --json # JSON レポート
bun run bench:analysis          # 性能ベースライン JSON
```

## 3. 検出品質（合成 exact-span コーパス v2）

- コーパス SHA-256:
- ケース数 / split 内訳:
- TP / FP / FN:
- Precision / Recall / F1:
- 不一致ケース:
- 前回との差分と要因:

## 4. 正常文負例コーパス v1

- コーパス SHA-256:
- ケース数:
- 診断件数 / 誤警告ケース数:
- 誤警告の内訳（ルール・tier・文例）:
- 前回との差分と要因:

## 5. 修正候補評価（rewrite-candidates-v1）

- コーパス SHA-256:
- ケース数 / pass・warn・reject 内訳:
- 不一致ケース:
- 意味評価器フックの確認（未設定・成功・低類似度・失敗・不正結果）:
- 前回との差分と要因:

## 6. 実ブラウザ入力遅延（ローカル Chromium）

- 実行コマンド: `bun run bench:browser`（JSON は `-- --json`）
- 実行日時 / ブラウザ / headless / URL:
- workload ごとのベースライン文字数、n、warmup:
- 入力→次フレーム p50 / p95（ms）:
- 入力→fast tier 診断反映 p50 / p95 / p99（ms）:
- 前回との差分と要因:
- 備考: fast tier debounce 100ms を含む。描画完了、deep/idle tier、Worker コールドスタート、実文書、本番ネットワークは含まない。

## 7. 性能（自前ルール CPU、合成ワークロード）

- 実行コマンド: `bun run bench:analysis`
- workload ごとの p50 / p95 / p99（ms）:
- 前回との差分と要因:
- 備考: ブラウザ入力遅延、Worker 通信、実文書は含まない。

## 8. テスト・ビルド

- `./node_modules/.bin/vitest run`:
- `./node_modules/.bin/tsc --noEmit`:
- `./node_modules/.bin/vite build`:
- Playwright（該当する場合）:

## 9. 解釈と未確認事項

- 実測した事実:
- 推測・未計測（実文書精度、ブラウザ入力遅延、意味保持など）:
