# enhance-paraphrase-generation

## 背景
Simple PPDB による語彙言い換え、文分割、箇条書き化、名詞連鎖・助詞重複の候補はあるが、名詞→動詞、条件分離、表形式、段落再構成などは未実装。生成と評価の責務も分離されていない。

## 現状の課題
- 生成候補が単一ソースに偏り、読み手向けの意図（短く/平易に/論理的に）で比較できない。
- 候補の生成に付随して安全評価が統一されていない。

## 目的
複数の生成器を共通インターフェースで束ね、候補を評価・ランキング・差分表示できるようにする。

## スコープ
- 名詞化動作の動詞化、重複文統合、条件節分離などの安全な候補生成
- 意図ラベル別のランキング
- 既存の `fixCandidates` / `AlternativePicker` / `DiffPreview` への統合

## 非スコープ
- ローカル生成モデル・外部LLMの標準搭載
- 意味保持を保証できない自動置換

## 機能要件
- 生成器は原文と診断コンテキストから候補と根拠を返す。
- すべての候補は `evaluateRewriteCandidate` を通し、reject は提示しないか明示的にブロックする。
- 複数候補は意味保持/短く/平易/論理/フォーマル/視覚の意図でタグ付けする。

## 非機能要件
- 生成は決定的・オフラインで、候補数上限を設ける。

## アーキテクチャ
`src/core/refactor/generators/*` → `evaluator` → `rank` → 既存 Diagnostic alternatives。

## OSS選定
Sudachi 同義語辞書・WordNet は条件付き、Simple PPDB は継続採用。研究は `docs/research/paraphrase-refactoring.md`。

## UI仕様
候補ピッカーに意図タグ・リスク理由・改善効果を表示。差分は既存 `DiffPreview` を再利用。

## データ構造
`RewriteCandidate { text, intent, generator, confidence, protectedSpanCheck }`。

## 障害モード
生成器の失敗は他候補に影響させない。候補0件なら元の表示を維持。

## セキュリティ / ライセンス
生成はローカル。追加辞書はライセンス台帳に従う。

## テスト計画
操作別の正例・負例・保護要素保持・意味変更リスク・候補順位・UI E2E。

## 受入条件
- 新操作ごとに安全評価と受入テストがある。
- 既存の Safe Fix と候補ピッカーに回帰がない。

## 実装タスク
- [x] 名詞化動作の動詞化候補の安全化（commit 830030e）
- [x] ~~条件節分離の候補生成~~ — N/A: research doc §1 の方針通り診断専用に留めるべき領域として削除
- [x] 意図ラベル付きランキング（commit 830030e）
- [x] 重複文統合の安全化と類似文検出（commit aaeb4d0, 1ba3436）
- [x] 段落分割候補（commit 1e07a62）
- [x] 意図フィルタ UI（commit e8ccc9c）
- [x] demonstrative-provider tsc エラー解消（commit 9f8d2a1）
- [x] normal-text コーパス拡張（commit 331c006）
- [x] ~~用語説明追加候補~~ — N/A: TermEntry に正式名称フィールドがなく、空欄テンプレートだけでは有用性が低いため。用語集の拡張後に再検討
- [x] 曖昧要求の具体化テンプレート（commit 747c9da）— weak-specification / unclear-requirement の全26エントリに空欄テンプレートを付与。`suggestion` のみ・値は捏造しない・intent は plainer
- [x] 意図フィルタ UI の E2E テスト追加（commit d239501）
- [x] 表形式化・文結合・条件分離・語順変更の実現可能性調査（commit c47a1b5）— sasara (係り受け), Ruri v3 30m (埋め込み), ja-nli-v1 (NLI) がブラウザ内で利用可能。語順変更は「診断のみ」推奨。詳細は `docs/research/p26-p27-feasibility.md`
- [x] 外部 LLM オプトイン設計メモ（commit c47a1b5）— localhost デーモン連携（パターンB）を推奨。既定オフ・送信前プレビュー・suggestion 限定。詳細は `docs/research/p26-p27-feasibility.md`

## 依存関係
`implement-diagnostic-inspector-and-rewrite-safety`、`implement-rewrite-quality-evaluation`。

## ロールバック
生成器単位で無効化可能。共通評価を外す場合は既存候補のみに戻す。
