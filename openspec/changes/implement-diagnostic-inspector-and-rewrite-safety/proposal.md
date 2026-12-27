# implement-diagnostic-inspector-and-rewrite-safety

## 背景
診断パネルはメッセージ・ルールID・修復候補・差分を表示するが、「なぜ問題か」「読み手への影響」「意味変更リスク」「候補が保護要素を保つか」が不足している。

## 現状の課題
- 候補を適用する前に数値・日付・URL・コード・否定・条件などが失われるかを機械的に検査していない。
- 重要度や修正種別から意味変更リスクを読み取る統一モデルがない。

## 目的
診断インスペクタで問題の種類・影響・改善効果・リスク・信頼度を説明し、候補適用前に保護要素検査で危険な修正を止める。

## スコープ
- `describeDiagnostic` による説明生成
- `evaluateRewriteCandidate` による fail-closed な候補評価
- AlternativePicker への評価結果表示と reject 時の適用ブロック

## 非スコープ
- 意味類似度・NLI による高度評価（`implement-rewrite-quality-evaluation` で扱う）
- 全文の一括 Suggestion 適用

## 機能要件
- 候補が数値・単位・日付・URL・インラインコード・英字語・否定・条件・義務/推奨/任意を減らす場合は reject とし、適用ボタンを無効化して理由を表示する。
- 文全体の削除は warn として理由を表示する。
- 極端な長さ変化は warn とする。

## 非機能要件
- 追加の解析を走らせず O(n) の文字列検査で完結する。

## アーキテクチャ
`src/core/diagnostic-insight.ts`、`src/core/rewrite/evaluate.ts`、`DiagnosticsPanel.tsx`。

## OSS選定
現時点はルールベースで十分。NLI/埋め込みは研究調査の条件付き候補。

## UI仕様
各診断に折りたたみ「問題の詳細」を表示。候補選択時に `確認が必要です:` / `適用できません:` の理由をインライン表示。

## データ構造
既存 `Diagnostic` は変更しない。評価は `original` と `candidate` から導出。

## 障害モード
保護パターンに一致しない通常の言い換えは pass。誤検知時は理由を表示し、利用者が手動編集できる。

## セキュリティ
ローカル処理のみ。

## テスト計画
`tests/core/diagnostic-insight.test.ts`、`tests/core/rewrite-evaluate.test.ts`、既存の候補ピッカーE2E。

## 受入条件
- 保護要素を失う候補は UI から適用できない。
- 既存の Safe Fix / Suggestion の適用フローに回帰がない。

## 実装タスク
- [x] 初期実装とテスト
- [x] 評価理由のルール別メッセージ精緻化（ルール固有の改善効果と削除理由、文体・推測/断定・主体/対象の検査）
- [x] 候補ランキングへの評価スコア統合（`rankRewriteCandidates` と評価バッジ）

## 依存関係
`implement-rewrite-quality-evaluation`。

## ロールバック
評価関数の呼び出しを外せば従来の候補表示に戻る。
