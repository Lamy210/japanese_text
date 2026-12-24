# SchneeWrite Roadmap — 日本語文章のリファクタリングと視覚的静的解析

> **Status**: Phase 0 PoC完了 / Phase 1 (P0) 完了 / Phase 2 (P1) 完了 / Phase 3 (P2) 一部完了（全Prose Smell実装済み・精度向上は継続）
> **Last Updated**: 2026-12-24
> **Related**: [Analysis Packs v5 Design](../superpowers/specs/2026-10-23-analysis-packs-nlp-detailed-design-v5.md), [Phase 0 PoC Initiative](../../hindsight/kp-b50979ad8515407da84f9db77c329bf0)

## 概要

SchneeWriteは、japanese_textに「文章リファクタリング＋視覚的静的解析」機能を提供する構想です。
単なる誤字脱字チェックではなく、**文章の複雑さ・簡潔さ・読みやすさを改善するためのツール**として、
ソースコードの静的解析やリファクタリングに相当する機能を日本語文章に対して実現します。

### ビジョン: 「日本語版Biome + 文章リファクタリング + 視覚的静的解析」

- **ブラウザ完結・LLM不使用**の既存方針を維持
- 既存OSS（textlint, Lindera, sentence-splitter等）を最大限活用
- 独自開発は「複雑性評価・視覚化・改善候補の統合・エディタ操作性」に集中

---

## 3層解析アーキテクチャ

全部を常時動かす必要はありません。入力中は軽量な解析だけを行い、一時停止時や保存時に詳細解析を実施します。

| Layer | 役割 | エンジン | 実行タイミング |
|-------|------|----------|----------------|
| **Layer 1: リアルタイム** | 品詞・文法・冗長表現・Markdown・文の長さ | textlint, Lindera/kuromoji, sentence-splitter, markdownlint | 入力中 (Fast/Deep Tier) |
| **Layer 2: 詳細解析** | 係り受け・複雑性・指示語・意味関係 | GiNZA, KWJA, 言い換え辞書 (Optional) | 一時停止/保存時 (Idle Tier) |
| **Layer 3: リファクタリング** | 短縮・言い換え・文章分割・意味保持確認 | ルールベース + 任意LLM連携 | ユーザー明示操作時 |

---

## 主要機能と実装状況

### ✅ Phase 0 PoC (完了)

| 機能 | 状態 | ファイル | 備考 |
|------|------|----------|------|
| Lindera WASM形態素解析アダプタ | ✅ 完了 | `src/core/nlp/lindera-adapter.ts` | UTF-8→UTF-16変換、sentenceId解決、OPFS辞書本番統合 |
| 文単位複雑性スコアリング関数 | ✅ 完了 | `src/core/metrics/sentence-complexity.ts` | 22テスト全パス。暫定アルゴリズム（文長+読点+述語推定+条件節+括弧） |
| CM6 Gutterヒートマップ拡張 | ✅ 完了 | `src/editor/complexity-gutter.ts` | デバウンス付きリアクティブ更新、ダークテーマ対応 |
| 改善ダッシュボード | ✅ 完了 | `src/components/MetricsDashboard.tsx` | 基本統計・複雑度バーチャート・冗長度・リーダビリティスコア |
| 冗長表現の安全なSuggestion化 | ✅ 完了 | `src/core/rules/fast/redundancy.ts` | 5エントリ追加（「ということになります→となります」等） |
| Vite 8 / WASM統合 | ✅ 完了 | `vite.config.ts` | `vite-plugin-top-level-await`削除、ネイティブサポート切替 |
| E2E自動検証 | ✅ 完了 | `e2e/schneewrite-poc.spec.ts` | Playwright 6/6パス |

### ✅ Phase 1 (P0): 「見える化」と「基本リファクタリング」（完了）

| 優先度 | 機能 | 状態 | ファイル | 備考 |
|--------|------|------|----------|------|
| P0 | 品詞別シンタックスハイライト | ✅ 完了 | `src/editor/pos-highlight.ts` | Lindera WASM + CM6 Decoration.mark()。9品詞の色分け+アクセシビリティ配慮 |
| P0 | NLP Controller統合 | ✅ 完了 | `src/state/nlp-controller.ts` | morphTokens signal + 1500msデバウンス + ライセンス同意ゲート |
| P0 | 冗長表現の強調と短縮候補 | ✅ 完了 | `src/core/rules/fast/redundancy.ts` | 5エントリ追加（fixKind: suggestion）。phase5e安全性原則準拠 |
| P0 | 文の長さ・複雑性ヒートマップ | ✅ 完了 | `src/editor/complexity-gutter.ts` | Gutter背景色で視覚化。300msデバウンス付きリアクティブ更新 |
| P0 | 改善ダッシュボード | ✅ 完了 | `src/components/MetricsDashboard.tsx` | 基本統計・複雑度バーチャート・冗長度・暫定リーダビリティスコア |
| P0 | Prose Smell診断の体系化 | ✅ 完了 | `src/core/rules/smell-mapping.ts` | 12ルール→9 Smellマッピング + DiagnosticsPanelバッジ表示 |
| P0 | IPADICライセンス承認フロー | ✅ 完了 | `src/components/SettingsDialog.tsx` | Settings UIチェックボックス + app-config-projectionラウンドトリップ |
| P0 | Vite 8 / WASM統合 | ✅ 完了 | `vite.config.ts` | vite-plugin-top-level-await削除、ネイティブサポート切替 |
| P0 | E2E自動検証 | ✅ 完了 | `e2e/schneewrite-poc.spec.ts` | Playwright 9/9パス |

### ✅ Phase 2 (P1): 「改善支援」と「比較」（完了）

| 優先度 | 機能 | 状態 | 備考 |
|--------|------|------|------|
| P1 | 類義語・平易な言い換え候補 | ✅ Simple PPDB完了 | Simple PPDB Japanese評価済み。Sudachi同義語辞書は未対応 |
| P1 | 文章分割候補 | ✅ 完了 | `style/sentence-split`。文末表現+接続表現の安全境界のみ対象。複数候補対応 |
| P1 | 箇条書き化候補 | ✅ 完了 | NLP Provider `style/enumeration-list`。名詞句列挙+述語の安全形のみ |
| P1 | リファクタリング前後の比較表示 | ✅ 完了 | インラインdiff UI（`DiffPreview`）。候補ピッカーの選択に追従 |
| P1 | 複数候補ピッカーUI | ✅ 完了 | Quick Fixの単一候補制限を解除 |
| P1 | Linderaライセンス承認フロー | ✅ 完了 | Settings UIにIPADIC利用同意チェックボックス追加（Phase 1 P0で前倒し実装） |

### 🔮 Phase 3 (P2): 「高度解析」（Optional）

| 優先度 | 機能 | 備考 |
|--------|------|------|
| P2 | GiNZA/KWJAによる詳細解析 | サーバーサイドAPI or ローカルPython環境 |
| P2 | 係り受け・指示語の連動ハイライト | 主語・目的語・述語の関係可視化 |
| P2 | 仕様書向け文章スメル検出 | Weak Specification ✅ (`style/weak-specification`) / Unclear Requirement ✅ (`style/unclear-requirement`) / その他のスメルは未対応 |
| P3 | 任意のAIリファクタリング | オプトイン、ブラウザ完結方針の例外 |

---

## 文章スメル（Prose Smell）体系

プログラミングにおけるコードスメルのように、文章にも改善の兆候を定義します。

| Smell | 内容 | 検出方法 | 現状 |
|-------|------|----------|------|
| Long Sentence | 長すぎる文 | `style/sentence-length` | ✅ 実装済み |
| Dense Paragraph | 情報が集中した段落 | `style/paragraph-density` | ✅ 実装済み |
| Redundant Expression | 冗長な表現 | `wording/redundancy` | ✅ 実装済み |
| Nested Clause | 条件・修飾の深い入れ子 | `style/nested-clause` + 複雑性スコア | ✅ 実装済み |
| Duplicated Statement | 同じ内容の繰り返し | `style/repeated-phrase` | ✅ 実装済み |
| Mixed Terminology | 用語の混在 | `wording/terminology` | ✅ 実装済み |
| Ambiguous Subject | 曖昧な主語 | `style/ambiguous-subject`（決定的ヒューリスティック） | ✅ 実装済み（形態素解析で拡張予定） |
| Unresolved Reference | 参照先が不明な指示語 | `style/unresolved-reference`（決定的ヒューリスティック） | ✅ 実装済み（係り受け解析で拡張予定） |
| Weak Specification | 基準が曖昧な要求 | `style/weak-specification` | ✅ 実装済み |
| Unclear Requirement | 要求が未確定・判定不能 | `style/unclear-requirement` | ✅ 実装済み |
| Excessive Abbreviation | 略語の多用 | `style/excessive-abbreviation` + 用語集連携 | ✅ 実装済み |
| Paraphrase Candidate | 平易な言い換えができる表現 | `wording/simple-ppdb`（形態素解析 + Simple PPDB） | ✅ 実装済み（NLP） |
| List Candidate | 箇条書きにできる列挙 | `style/enumeration-list`（形態素解析） | ✅ 実装済み（NLP） |

---

## 複雑性スコアの指標

文単位の複雑性を以下の加重和で算出します（暫定アルゴリズム）。

| 指標 | 重み | 検出内容 |
|------|------|----------|
| 文の長さ | 0.05/文字 | 一文に情報が詰め込まれている |
| 読点数 | 0.8/個 | 文が長く複雑になっている可能性 |
| 述語数 | 1.5/個 | 複数の処理や主張が混在（形態素解析で精密化予定） |
| 条件節数 | 1.2/個 | 条件分岐が複数存在 |
| 括弧・挿入句数 | 0.6/個 | 補足説明が多い |

**レベル判定**: simple (<2) / moderate (<4.5) / complex (<7) / very-complex (≥7)

> ⚠️ 現在の述語推定は正規表現ベースの暫定実装です。Lindera統合後に形態素解析ベースへ移行します。

---

## 採用OSS・言語資源

### 日本語校正・ルールエンジン

| OSS | 用途 | 推奨度 | 状態 |
|-----|------|--------|------|
| textlint | 文章校正エンジン | ★★★★★ | ✅ 統合済み |
| ja-technical-writing | 技術文書向けルール | ★★★★★ | ⏳ 評価中 |
| preset-japanese | 一般文書の校正 | ★★★★☆ | ⏳ 評価中 |
| ja-no-redundant-expression | 冗長表現の検出 | ★★★★★ | ⏳ 統合検討中 |
| morpheme-match | 品詞・活用形ルール | ★★★★★ | ⏳ 統合検討中 |
| textlint-rule-prh | 用語・表現の置換 | ★★★★★ | ✅ 用語集で代替 |

### 日本語解析エンジン

| OSS | 用途 | 実行環境 | 状態 |
|-----|------|----------|------|
| Lindera | 形態素解析 | Rust/WASM | ✅ PoC完了 |
| sentence-splitter | 文分割・位置情報 | JavaScript | ✅ 統合済み |
| kuromoji.js | 形態素解析 | JavaScript | ⏳ Linderaと比較検証 |
| GiNZA | 構文・係り受け解析 | Python | ⏳ Phase 3 (Optional) |
| KWJA | 高度統合日本語解析 | Python | ⏳ Phase 3 (研究対象) |

### 言い換え・難易度・文章改善の言語資源

| OSS・データセット | 用途 | ライセンス | 状態 |
|------------------|------|-----------|------|
| Sudachi同義語辞書 | 同義語・類似表現 | Apache-2.0 | ⏳ Phase 2 |
| Simple PPDB Japanese | 平易な日本語への言い換え | CC BY-SA | ✅ 採用済み (Simple PPDB Provider) |
| jreadability | 日本語文章の難易度推定 | - | ✅ 計算式参考 |
| Japanese WordNet | 類義語・語義・用例 | NICT | ⏳ Phase 3 |

---

## 設計原則

1. **ブラウザ完結・LLM不使用**: コア機能はブラウザ内で完結。LLM/GiNZA/KWJAはオプトインのOptional Provider
2. **元文保持を優先**: リファクタリング候補は全てSuggestion（info-level）。Safe Fixはtypography限定
3. **Analysis Packs v5との統合**: 新規機能はAP-03以降のPackとして実装
4. **辞書データの分離管理**: 外部辞書は拡張機能本体と分離し、ライセンス条件を満たす形でOPFS/IndexedDBに格納
5. **合成コーパス ≠ 実世界精度**: 実文書での誤検知率計測が必須

---

## 既知の制約と課題

1. **Lindera IPADICライセンスゲート**: `licenseReview: 'pending'` のため、Workerは辞書ロード時に `provider-unavailable` を返す。Settings UIでの承認フロー実装が必要
2. **述語推定の精度**: 形態素解析前の簡易正規表現ベース。Lindera統合後に精密版へ移行
3. **Gutter描画**: 1行に複数文がある場合は最高スコアを採用。文途中でのグラデーション表示は未対応
4. **パフォーマンス**: `scoreSentenceComplexity()` は同期計算。長文書ではWorker化または增量計算の検討が必要
5. **箇条書き化候補**: 形態素解析（Lindera + IPADIC同意）が必要。列挙が名詞句で、直後が限られた助詞の場合のみ提案する保守的な実装

---

## 参考リンク

- [Analysis Packs v5 Detailed Design](../superpowers/specs/2026-10-23-analysis-packs-nlp-detailed-design-v5.md)
- [NLP Implementation Roadmap](../superpowers/plans/2026-10-23-analysis-packs-nlp-implementation-roadmap.md)
- [Phase 5E Redundancy Safety](../superpowers/specs/2026-10-22-phase5e-redundancy-safety.md)
- [Business Writing Review Plan](../business-writing-review-plan.md)
