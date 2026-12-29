# ベースライン計測結果（2026-12-26 / 実ブラウザ計測を 2026-12-29 に追加）

> 実測値です。合成データ・合成コーパスに対する結果であり、実文書での精度やブラウザ入力遅延を保証するものではありません。

## 1. 検出品質（exact-span 合成コーパス v2）

コマンド: `./node_modules/.bin/vitest run tests/corpus/japanese-quality-v2.test.ts --reporter=verbose`

- ケース数: 172（positive 72 / negative 100、development 91 / holdout 81）
- 対象: 10ルール（二重敬語、依頼表現、助詞重複、同語反復、名詞化動作、重複句、冗長表現、接続詞3種）
- 集計: TP 78 / FP 0 / FN 0、Precision 1.00 / Recall 1.00 / F1 1.00（**この合成コーパス上での値**）
- 負例の誤警告率: 0 / 100
- 注記: 作者が作成した合成フィクスチャであり、実世界の精度推定ではない。`tests/corpus/scorer.ts` と `quality-summary.ts` で exact-span を評価。

### 正常文負例コーパス v1

コマンド: `./node_modules/.bin/vitest run tests/corpus/normal-text-v1.test.ts`

- ケース数: 32（business / technical / chat / report / academic / general / markdown / ui）
- 対象: general プリセットの全自前ルール（fast / deep / idle）
- 結果: 診断 0 件（誤警告 0 / 32）
- 注記: 作者が作成した正常文フィクスチャであり、実世界の誤警告率ではない。ルール追加・変更時の回帰検出用。

## 2. 性能（自前ルール CPU、合成ワークロード 10,000 UTF-16）

コマンド: `bun run bench:analysis`（environment: bun 1.4.2 / darwin / arm64、warmups 2、iterations 5）

| workload | fast p50 / p95 (ms) | deep-own p50 / p95 | idle p50 / p95 | all-own-fresh p50 / p95 | all-own-shared p50 / p95 |
|---|---:|---:|---:|---:|---:|
| prose | 13.8 / 15.2 | 1.8 / 3.6 | 1.9 / 2.2 | 19.0 / 25.7 | 14.4 / 15.3 |
| markdown | 18.1 / 20.3 | 6.1 / 6.6 | 5.9 / 7.0 | 34.4 / 46.8 | 22.4 / 27.9 |
| repetition | 22.3 / 30.8 | 3.6 / 4.0 | 3.7 / 6.2 | 27.5 / 31.3 | 30.3 / 31.5 |
| long-sentence | 13.3 / 26.5 | 2.8 / 3.0 | 1.5 / 7.5 | 20.9 / 23.3 | 12.6 / 14.7 |

- スコープ: 自前ルールの CPU 時間とコンテキスト構築のみ。Worker 通信、ブラウザ描画、textlint アダプタ、実文書は含まない。
- smoke 実行（1,000 / 10,000 UTF-16）も成功。
- 共有コンテキスト（`prepareOwnRuleExecution`）による再利用が `all-own-shared` に現れる。

## 3. テスト・ビルド（同日時点）

- `vitest run`: 203 files / 2,288 tests passed（本ターンの新規テスト27件 + 追加ルールテスト42件 + 共有ストア/F1テスト5件を含む）
- `tsc --noEmit`: 成功
- `vite build`: 成功（既存の INEFFECTIVE_DYNAMIC_IMPORT 警告2件のみ）
- Playwright: 19 passed（dev server :3000）
- 新規: `tests/core/metrics/cognitive-load.test.ts` 10件、`tests/core/diagnostic-insight.test.ts` 6件、`tests/core/rewrite-evaluate.test.ts` 11件、`tests/rules/vague-quantity.test.ts` 24件、`tests/rules/generic-link-text.test.ts` 18件、`tests/state/complexity-analysis.test.ts` 5件

## 4. 未確認・次の計測

- 実ブラウザでの INP（PerformanceObserver による実操作収集）、メモリ使用量（未計測）
- 実文書コーパスでの Precision / Recall（未整備・ライセンス確認が必要）
- 言い換え候補の意味保持評価（保護要素ルールのみ実装、意味類似度/NLI は未導入）
- 正常文負例は作者作成の32件のみ（実文書での誤警告率は未計測）

## 5. 再現用の品質サマリ出力

- `bun run bench:quality`: 上記 1〜2 と修正候補評価コーパス v1 の品質サマリを Markdown で出力（`-- --json` で JSON）。
- コーパス SHA-256、TP/FP/FN、Precision/Recall/F1、ルール別・split別、正常文負例の誤警告、修正候補の pass/warn/reject 内訳を出力する。
- 不一致ケース、正常文負例の誤警告、修正候補評価の不一致がある場合は終了コード 1。合成フィクスチャの回帰確認用であり、実文書の精度ではない。
- 修正候補評価コーパス v1（`tests/corpus/rewrite-candidates-v1.json`、17件）: pass 5 / warn 5 / reject 7。保護要素・否定・条件・義務・推論・主体/対象の欠落を reject、削除・丁寧語・極端な長さ変化・任意の意味評価器による低類似度を warn とする回帰を確認。意味評価器は `SemanticSimilarityEvaluator` として任意フックで渡し、未設定・例外・不正結果時はルール評価のみで判定する。
- 実行記録の雛形は `docs/research/benchmark-run-template.md`。変更前後で同じコマンド・同じコーパスを使って記録する。

## 6. 実ブラウザ入力遅延（ローカル Chromium、2026-12-29）

コマンド: `bun run bench:browser`（環境: HeadlessChrome/161.0.8219.4 / macOS / localhost:3000、warmups 2、iterations 10）

- 計測: クリーンな合成文書（診断0件）の末尾へ「，」を1文字入力し、ブラウザの `input` イベントから次の `requestAnimationFrame` コールバックまでと、fast tier の診断 `typography/punctuation` が診断パネルに描画されるまでを計測。
- 診断反映にはアプリ既定の fast tier debounce 100ms と Worker 往復、DOM 更新を含む。Worker のコールドスタート、deep/idle tier、NLP モデル、描画完了そのもの、本番ネットワーク、実文書は含まない。

| workload | ベースライン文字数 | n | 入力→次フレーム p50 / p95 | 入力→診断反映 p50 / p95 / p99 |
|---|---:|---:|---:|---:|
| small | 1011 | 10 | 7.6 / 10.9ms | 112.4 / 116.3 / 116.3ms |
| large | 10007 | 10 | 9.9 / 13.4ms | 122.4 / 125.9 / 125.9ms |

- 入力→次フレームの p95（10.9 / 13.4ms）は OpenSpec の入力操作追加遅延 p95 50ms 目標を下回った。
- 入力→診断反映の p95（116.3 / 125.9ms）は fast tier debounce 100ms を含む。debounce を単純に差し引いた参考値は p95 で約 16.3 / 25.9ms だが、これは実測内訳ではなく概算。
- 絶対値はローカル環境・ヘッドレス Chromium・合成文書に依存する。共有 CI の性能ゲートには使用しない。
- `e2e/browser-latency.spec.ts` は同じ計測を 5 回 + warmup 1 回で実行し、0件のベースラインと広いサニティ上限のみを検証する（`bun run bench:browser` は既定 10 回 + warmup 2 回）。
