# OpenSpec — Japanese Writing Toolkit / SchneeWrite

このディレクトリは、既存の `docs/vision/schneewrite-roadmap.md` と `docs/analysis-packs/` の設計を踏まえ、
独立してレビュー・実装・検証できる変更提案（Change）を管理します。

- 変更提案は `openspec/changes/<change-id>/proposal.md` に置きます。
- 各提案は 背景 / 現状の課題 / 目的 / スコープ / 非スコープ / 機能要件 / 非機能要件 / アーキテクチャ / OSS選定 / UI仕様 / データ構造 / 障害モード / セキュリティ / ライセンス / テスト計画 / 受入条件 / 実装タスク / 依存関係 / ロールバック を含みます。
- 調査の正本は `docs/research/`、実装済みルールの正本一覧は `docs/detection/DETECTION_CATALOG.md` です。
- 既存の承認・レビュー・CI・マージ規則を遵守し、承認前に製品コードへ反映しません（本セッションで既に実装・検証した初期 increment は各提案に「初期実装済み」と明記）。
