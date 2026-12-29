# integrate-japanese-linguistic-providers

## 背景
Lindera WASM + IPADIC の導入基盤（同意・OPFS・SHA検証）はあるが、NLP診断は Registry / Analysis Catalog / Resolver の外にあり、4 Provider に限られる。GiNZA/KWJA は未導入。

## 現状の課題
- 形態素解析結果が複数機能で再利用されず、Provider 追加ごとに再解析リスク。
- Analysis Pack の実行時ゲートが辞書Packに偏り、設定と実動作が一致しない箇所がある。
- 係り受け・談話解析がなく、主述関係・指示語参照・論理整合の精度が低い。

## 目的
`Morphological → Syntax → Lexical → Semantic → Discourse → CognitiveLoad → Rewrite → Aggregator` の共有 `AnalysisSnapshot` を導入し、解析結果を一度だけ計算して再利用する。

## スコープ
- NLP Provider を Registry 経由の診断に統合
- `AnalysisSnapshot` の型と共有キャッシュ
- IPADIC 既存経路の安定化、将来の依存解析アダプタ境界

## 非スコープ
- ブラウザ外のサーバーAPI常設
- 外部LLMの標準依存

## 機能要件
- 同一リビジョン・同一入力ではトークナイザを再実行しない。
- Provider は失敗を隔離し、利用不可時は高速ルールへフォールバックする。
- すべての出力は UTF-16 オフセットと revision を持つ。

## 非機能要件
- 解析は Worker で実行、キャンセル・タイムアウト・リソース上限を持つ。
- 辞書はオンデマンド・遅延ロード。

## アーキテクチャ
`src/worker/nlp.worker.ts` / `src/state/nlp-controller.ts` / `src/core/nlp/*` を基盤に、共有 Snapshot を状態層へ公開。依存解析は別 Worker または WASM モジュールとして追加し、モジュール境界を分ける。

## OSS選定
Lindera（採用済み）、GiNZA/KWJA/KNP/Juman++ 等は `docs/research/oss-survey-textlint-nlp.md` の評価に従い PoC 判断。

## UI仕様
ヘッダーの NLP 状態チップ、Settings の同意・IPADIC インポート、診断の出典バッジを維持・拡張。

## データ構造
`MorphToken` / 新規 `AnalysisSnapshot { revision, tokens, dependencies?, diagnostics }`。

## 障害モード
辞書未導入・ハッシュ不一致・Worker例外・タイムアウト時は NLP 提案を無効化し、既存 fast/deep ルールを継続。

## セキュリティ / ライセンス
同意なしに辞書を読み込まない。公式アーカイブの SHA-256 とサイズを検証。依存解析辞書も同様の検証を通す。

## テスト計画
Provider 契約テスト、revision ゲート、Worker 障害・辞書ロード失敗、オフライン受入、性能ベンチ。

## 受入条件
- 同じ解析結果を複数 Provider が再利用していることをテストで確認。
- 辞書なし環境で既存機能に回帰なし。

## 実装タスク
- [x] Snapshot 型と共有キャッシュ（`src/core/nlp/analysis-snapshot.ts`。revision・documentType・sourceUtf16Length をキーに MorphToken 配列を共有し、4 Provider が同一参照を再利用する）
- [x] NLP Provider の Registry 統合（`src/core/rules/providers/nlp.ts`。4ルールを advertise-only マニフェストとして登録し、`config.rules[id].enabled` トグルが `nlpSuggestions` と両方で診断を制御する。プリセットにも追加済み）
- [x] 依存解析 PoC の評価と採否記録（`docs/research/dependency-parsing-decision.md`。GiNZA/KWJA/KNP/Juman++ 等はブラウザ完結・local-first の不変条件と相容れないため PoC 実施前に不採用。形態素+限定パターンのヒューリスティックを維持）

## 依存関係
`expand-lexical-resources`、`optimize-analysis-performance`。

## ロールバック
Provider ごとにフィーチャーフラグで無効化可能とし、Snapshot 未生成時は現行経路へ戻す。
