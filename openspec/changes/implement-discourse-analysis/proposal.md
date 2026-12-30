# implement-discourse-analysis

## 背景
文書全体の話題変化・重複説明・論理構造・指示語参照は一部のヒューリスティックとスメルでしか扱えていない。意味解析は外部モデルなしでは高精度が出にくい。

## 現状の課題
- 段落間の話題一貫性や因果の飛躍を検出できない。
- 参照先の候補提示が前方/後方の有無確認に留まる。

## 目的
文書全体の構造・重複・参照・話題の変化を、説明可能な指標と確認候補として提示する。

## スコープ
- 段落類似度・重複説明・話題変化の指標
- 指示語候補の距離・候補数スコア
- 論理接続の表層的不整合の確認候補

## 非スコープ
- 談話関係の高精度自動判定
- 外部LLMによる要約・生成

## 機能要件
- 指標と確認候補を分離し、候補は info 中心。
- 根拠（該当文・距離・候補）を表示。
- 文書タイプ誤判定で大量警告を出さない。

## 非機能要件
- 大規模文書では段落単位キャッシュと Worker で処理。

## アーキテクチャ
将来の `DiscourseProvider` が `AnalysisSnapshot` のトークン・文埋め込みを利用。まずは軽量な統計指標から開始。

## OSS選定
埋め込みは Ruri v3 量子化ONNXをPoC候補、評価データは UD Japanese 等を評価専用で検討（`oss-survey-models-datasets.md`）。

## UI仕様
ダッシュボードに話題変化・参照距離の指標。診断は既存パネルに表示。

## データ構造
`DiscourseSignal { type, span, score, evidence }`。

## 障害モード
モデル未導入時は統計指標のみ。Worker失敗時は非表示。

## セキュリティ / ライセンス
モデルは遅延ロード・ライセンス確認。テキスト外部送信なし。

## テスト計画
合成文書の話題変化・重複・参照テスト、誤検知負例、性能テスト。

## 受入条件
- 指標が根拠とともに説明できる。
- モデルなしでも軽量指標が動作する。

## 実装タスク
- [x] 段落類似度の軽量指標（`src/core/metrics/paragraph-similarity.ts` + `src/state/discourse-analysis.ts`。MorphToken から隣接段落間の内容語 Jaccard 類似度を計算し、話題急転・重複説明の件数を MetricsDashboard の「談話」セクションに表示）
- [x] 指示語候補スコアの拡張（CT-01/CT-03。2026-12-29 完了。wording/demonstrative-reference と wording/demonstrative-density を NLP プロバイダに登録）
- [x] 意味埋め込み PoC の評価（2026-12-29 不採用決定。Ruri v3 ONNX はモデル過大・公式ONNX欠如のため見送り）

## 依存関係
`integrate-japanese-linguistic-providers`、`expand-lexical-resources`。

## ロールバック
Discourse 機能を無効化しても既存ルールは独立して動作。
