# expand-japanese-detection-catalog

## 背景
既存79ルールは表記・定型表現・Markdown・一部の構文/要求表現をカバーするが、文法・係り受け・談話・論理・文脈の検出が薄い。研究調査で104候補を整理した。

## 現状の課題
- ルール在庫が表記寄りで、読み手の理解負荷に直結する主述ねじれ・係り受け曖昧・範囲境界などを検出できない。
- 誤検知を避けるため、文脈依存の候補を info として安全に提示する仕組みが不足。

## 目的
検出カタログを継続的に拡張し、実装済み・候補・評価結果を一元管理する。

## スコープ
- `docs/detection/DETECTION_CATALOG.md` の更新運用
- fast regex / 形態素解析で高精度に見える候補から段階実装（範囲境界、逆接連続、漢語密度、リンク/alt など）
- 正常文負例コーパスの拡充

## 非スコープ
- 研究調査の全104候補を一括実装すること
- 自動修正の範囲拡大

## 機能要件
- 新ルールは CoreRule 契約に従い、positive/negative/boundary/Unicode/mask/preset テストを持つ。
- 文脈依存ルールは info、置換は suggestion、Safe Fix は機械的変換のみ。
- スメル対応・プリセット収録・`nativeRuleIds` 登録順を同期する。

## 非機能要件
- 入力中 fast レイヤーの p95 を悪化させない。重い解析は deep/idle に置く。

## アーキテクチャ
`src/core/rules/{fast,deep,markdown}` → `builtin.ts` → `presets.ts`、必要に応じ `smell-mapping.ts` と NLP Provider を利用。

## OSS選定
textlint ルール群・Lindera・Kuromoji 等の比較は `docs/research/oss-survey-textlint-nlp.md` を参照。既存で足りるものは再実装しない。

## UI仕様
診断パネルに既存の重大度・スメル・修正候補・差分・インスペクタが表示される。追加UIは不要。

## データ構造
既存 `Diagnostic`（UTF-16 start/end, severity, fixKind, replacement, alternatives, smell）を維持。

## 障害モード
ルール例外は既存の `ruleErrors` に分離し他ルールを継続する。マスク漏れは負例テストで防ぐ。

## セキュリティ / ライセンス
ブラウザ完結・外部送信なし。新規OSS/辞書はライセンス確認後に採用。

## テスト計画
vitest（ルール単体・rule-provider・preset-coverage）、`tests/corpus` の exact-span、Playwright、`bench:analysis`。

## 受入条件
- 追加ルールが登録順・プリセット・テストに反映される。
- 全 vitest / tsc / build / e2e が成功する。
- 正常文負例で新規誤検知がない。

## 実装タスク
- [x] 候補から次期バッチを選定 — AM-05, LG-07, RD-07, DN-06, VS-05, VS-06 の6件
- [x] ルール・テスト・カタログ更新 — 全6件完了（commit `54c2f79`, `7e2dc55`）
- [ ] コーパス負例追加とベースライン比較

## 依存関係
`docs/research/detection-catalog-linguistics.md`。高度な候補は `integrate-japanese-linguistic-providers` に依存。

## ロールバック
各ルールは独立コミット。問題時は登録・プリセット・カタログ行を戻す。
