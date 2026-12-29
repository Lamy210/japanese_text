# 依存解析 PoC の評価と採否記録

- 決定日: **2026-12-30**
- 決定者: Lamy210
- 対象イニシアチブ: `openspec/changes/integrate-japanese-linguistic-providers`
- 状態: **不採用（PoC 実施前に却下）**

---

## 1. 背景と目的

`integrate-japanese-linguistic-providers` proposal の実装タスクの一つに「依存解析 PoC の評価と採否記録」があった。同 proposal の OSS選定項目は、GiNZA / KWJA / KNP / Juman++ 等について `docs/research/oss-survey-textlint-nlp.md` の評価に従い PoC 判断を行うとしていた。

本ドキュメントは、同調査の結果を踏まえて **PoC を実施せず不採用とする判断** とその根拠を記録する。

## 2. 評価対象

| # | OSS | 種別 | 調査結果（2026-12-26 時点） |
|---|-----|------|-----------------------------|
| 22 | GiNZA | spaCy ベースの日本語 NLP（トークン化・POS・NER・依存構造・文節） | Stars 889 / v5.3.1 / MIT / Python + spaCy 必須。Transformer モデルは 16GB メモリ。 |
| 23 | KWJA | 基盤モデル統合解析器（誤字補正・形態素・NER・依存・述語項・共参照・談話） | Stars 152 / v2.6.0 / MIT / Python + PyTorch + Transformers。チェックポイントは Hugging Face から DL。 |
| 24 | KNP | 構文・格・照応解析システム | Stars 35 / 停滞 / BSD 相当 / C++ ネイティブ、JUMAN/Juman++ + 2.6GB 辞書必須。 |
| 25 | Juman++ | RNN 言語モデル形態素解析器 | Stars 414 / v2.0.0-rc4 / Apache-2.0 / C++ ネイティブ、アーカイブ 316MB。 |
| 26 | Stanza | Stanford NLP（60言語対応） | Python + PyTorch。ブラウザ不可。 |
| - | CaboCha | 係り受け解析 | C++ ネイティブ、WASM 移植未検証。 |

総合スコアは `oss-survey-textlint-nlp.md` §4 で GiNZA 56 / KWJA 51 / Juman++ 42 / KNP 38 といずれも低く、「不採用（ブラウザ外）」と判定済み。

## 3. 判断基準（プロジェクト不変条件との照合）

本プロジェクト `japanese_text`（SchneeWrite）の不変条件は Hindsight memory "Key decisions" に記録されている通り：

1. **local-first / browser-complete / LLM-free** が標準構成。
2. 解析は Web Worker 内で完結。ネットワーク常設サーバーや外部 API は非スコープ。
3. 辞書・モデルはユーザーの明示的同意と SHA-256 検証を経て OPFS へ保存。
4. 初期バンドルサイズを増やさない。

各候補は次の理由で上記条件と衝突する。

| 衝突点 | GiNZA | KWJA | KNP | Juman++ |
|--------|-------|------|-----|---------|
| Python/ネイティブランタイム必須 | ✓ | ✓ | ✓ | ✓ |
| ブラウザ WASM 公式サポート | × | × | × | × |
| モデル/辞書サイズ | 59MB + spaCy + (Transformer 16GB) | 22MB + PyTorch + HF checkpoints | 2.6GB 辞書 | 316MB アーカイブ |
| ライセンス不確実性 | SudachiDict NOTICE | HF チェックポイント CC-BY-SA 等混在 | KNP 辞書 Unknown | 学習モデル Unknown |
| GPU/WebGPU 前提 | △（MPS/CUDA） | △（MPS/CUDA） | × | × |

**PoC を実施しても結論は変わらない**ことが調査時点で確定しているため、実装リソースを投じる正当性がない。

## 4. 決定

1. **GiNZA / KWJA / KNP / Juman++ / CaboCha / Stanza はいずれも採用しない。**
2. **ブラウザ内依存解析の PoC も実施しない。** 現行の Lindera WASM + IPADIC による形態素解析を形態論層の上限とし、構文・照応・談話解析が必要な診断ルールは実装しない。
3. **既存の限定的ヒューリスティックを維持する。** `style/ambiguous-subject`（二重「が」＋心理述語）や `style/unresolved-reference`（内容語の有無）など、係り受けを必要としない決定的パターンのみを提供する。
4. **将来の optional provider としても記録しない。** ローカルサーバー型デスクトップアプリへの方針転換がない限り、再評価の必要はない。

## 5. 影響範囲

### 5.1 影響あり（制約として受け入れ）

- `docs/research/detection-catalog-linguistics.md` の SY-04（係り受け曖昧さ）、SY-05（並列非対称）、SY-06（主述距離過大）、GR-07（主谓语ねじれ）、AM-06（主語省略）、AM-08（否定スコープ）、CT-01（指示語参照）、CT-05（文脈依存省略）、LG-02（接続詞論理不整合）、TY-07（同音異義語誤変換）は、高精度な実装に必要な係り受け・談話解析が導入できないため、**実装優先度を下げたまま**とする。
- これらの診断カテゴリーを今後検討する場合でも、形態素解析 + 正規表現 + 限定パターンによるヒューリスティック（誤検知率を犠牲にした低コスト版）のみを実装候補とする。その場合は「精度は限定的である」旨を診断メッセージとドキュメントに明記する。

### 5.2 影響なし

- 既存の Lindera WASM + IPADIC ベースの NLP Provider 4件（`wording/simple-ppdb`, `style/enumeration-list`, `wording/particle-repetition-morph`, `style/noun-chain-morph`）は継続。
- Phase 1 の `AnalysisSnapshot` 共有キャッシュ（commit 5da1bee）と Phase 2 の Registry 統合（commit 5039e9a）は、依存解析を含まない形態素トークンのみで成立しており、変更不要。
- proposal のデータ構造 `AnalysisSnapshot { revision, tokens, dependencies?, diagnostics }` の `dependencies?` フィールドは未導入のまま運用する。将来の拡張余地として型定義上 optional を維持するかどうかは、`expand-lexical-resources` イニシアチブ側の判断に委ねる。

## 6. 代替案の検討

| 代替案 | 検討結果 |
|--------|----------|
| ブラウザ内で小型依存解析モデルを WASM 化 | 2026-12-26 時点で実用的な日本語依存解析 WASM ビルドは確認できず。仮に存在してもモデルサイズと精度のトレードオフが厳しい。 |
| ローカル別プロセス（Python サーバー）を立てて HTTP 連携 | proposal の非スコープ「ブラウザ外のサーバーAPI常設」に抵触。SchneeWrite のデスクトップ版構想が具体化した段階で再検討する。 |
| 既存ルールの拡張（形態素 + 限定パターン） | detection-catalog-linguistics.md §5 の選定基準に基づき、実装価値・精度条件の明確さ・誤検知時の害の小ささを満たすものだけを個別に検討する。 |

## 7. 決定記録の参照先

- 一次調査: `docs/research/oss-survey-textlint-nlp.md`（2026-12-26、§3.22-3.26 / §4）
- アーキテクチャ監査: `docs/research/architecture-audit.md`（Syntax 層はヒューリスティック、GiNZA/KWJA は optional 未来構想）
- 検出カタログ: `docs/research/detection-catalog-linguistics.md`（依存解析が必要な診断 ID の列挙）
- Proposal: `openspec/changes/integrate-japanese-linguistic-providers/proposal.md`

## 8. ロールバック条件

次のすべてが満たされた場合のみ、本決定を再評価する。

1. SchneeWrite がブラウザ完結からデスクトップ / ローカルサーバー型へ方針転換する。
2. 日本語依存解析の純 WASM ビルド（モデル含む単体配布、50MB 以下、MIT 互換ライセンス）が公開され、性能・精度ベンチマークが公開される。
3. 既存の限定パターンヒューリスティックで解決できない診断ニーズが、ユーザーフィードバックまたは実文書評価で明確になる。

現状（2026-12-30）ではいずれも満たしていない。