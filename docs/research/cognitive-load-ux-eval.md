# 認知負荷 UX 評価・診断インスペクタ設計調査

- **Date**: 2026-12-26
- **Scope**: `src/core/metrics/*`, `src/components/MetricsDashboard.tsx`, `src/components/DiagnosticsPanel.tsx`, `src/editor/complexity-gutter.ts`, `src/core/rules/*`, `scripts/benchmark-analysis.ts`, `tests/performance/*`, `e2e/*`, `tests/corpus/*`
- **Status**: 調査・設計メモ（この文書のみ追加。コード変更なし）
- **前提**: ブラウザ完結・LLM 不使用、Safe Fix は文脈非依存に限定、リファクタリング候補は Suggestion 既定（`docs/vision/schneewrite-roadmap.md`）。本調査の認知負荷指標は「読者の理解度そのもの」ではなく、編集者への **参考プロキシ** である（`sentence-complexity.ts` のヘッダコメントも同じ立場）。

## 根拠レベルの表記

| 記号 | 意味 |
| --- | --- |
| A | 公開標準・仕様・一次資料の該当箇所を確認できる（WCAG 2.2、W3C ARIA 等） |
| B | 分野で広く受容された理論だが、本リポジトリで一次文献の原文・版を未確認（過信しない） |
| C | 本リポジトリの既存ヒューリスティック／暫定実装（校正断定に使わない） |
| U | Unknown。現行データでは算出できない、または妥当性未検証 |

---

## 1. 認知負荷の 8 次元

### 共通の考え方

- 認知負荷理論の「内在的負荷（内容そのものの難しさ）／外因的負荷（提示・UI による余計な負荷）／学習関連負荷」の区別は広く使われる枠組み（**B**。改訂議論もあり、単純な三分法を断定しない）。本リポジトリの診断・ダッシュボードは主に **外因的負荷を下げるための手がかり** を扱う。
- 作業記憶の容量は「約 4 チャンク」程度という Cowan (2001) の見積もり、Miller (1956) の 7±2 は古典的参照（**B**）。個別数値をこの repo のしきい値の根拠にはしない。
- 以下の「計算可能プロキシ」は既存の型・フィールドだけで算出できるものを優先する。`Diagnostic` は `{ id, ruleId, severity, message, start, end, line, column, fixKind, replacement?, alternatives?, documentation?, source }`（`src/core/types.ts`）。NLP トークンは `appState.morphTokens()`（`MorphToken.pos`, `startUtf16`/`endUtf16`）を想定。
- プロキシは **単文書内の相対比較・改善前後の差分** に使い、絶対的な「読める／読めない」判定には使わない。

### 1.1 語彙負荷（Vocabulary load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 語の意味・読み・専門性を思い出す／推測するためにかかる負荷。漢字熟語の連続、未知語・略語・専門用語の密度を含む。 |
| 根拠 | 語彙知識と読解の関係は一般的知見（**B**）。日本語の難易度式（jreadability 等）への言及はロードマップにあるが、本 repo での校正・検証は **U**。 |
| 計算可能プロキシ | ① `wording/simple-ppdb` の言い換え候補数（`Diagnostic` の `ruleId` 集計）② `style/max-kanji-continuous-length` の検出数（既定上限 6 文字、`factors` からは直接取れないので診断集計）③ `style/excessive-abbreviation`（段落あたり未定義略語、既定上限 5）④ `typography/non-joyo-kanji` の検出数 ⑤ `morphTokens` の品詞構成比（名詞率、未知語 `other` 率）⑥ `style/noun-chain-morph`（3 語以上の一般名詞連続、6 文字以上）⑦ 文字種別の漢字率（`text` の正規表現で算出可能）。 |
| 高い原因 | 専門漢語の連続、略語の初出定義なし、言い換え可能な難語の放置、固有名詞・カタカナ語の多用。 |
| 改善アイデア | 言い換え候補の提示（Simple PPDB の候補ピッカー）、初出時の定義促進、漢字連続への読点・送り仮名提案（現状は有効な自動修正なし）。語彙難易度の絶対値は辞書・頻度データが未整備のため **算出しない（U）**。 |

### 1.2 文法負荷（Grammar load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 活用・助詞・敬語・否定・時制などの文法的な取り違えを解く負荷。 |
| 根拠 | 統語解析の負荷は心理言語学で広く研究されるが、日本語個別の重み付けは **U**。以下は既存ルールのヒューリスティック（**C**）。 |
| 計算可能プロキシ | `wording/double-honorific`、`wording/honorific-request`、`wording/doubled-object-particle`、`wording/particle-repetition-morph`、`wording/particle-no-chain`、`wording/nominalized-action`（名詞化動詞）、`style/consecutive-conjunction`、`style/additive-conjunction-density`、`style/mixed-conjunction-density`、`wording/redundancy`、`style/tautology`、`wording/repeated-phrase` の診断件数。文単位では `sentence-complexity` の `predicateCount`（節あたり最大 1 の正規表現推定）を補助指標に使える。 |
| 高い原因 | 二重敬語、助詞の重複・連鎖、不要な名詞化（「確認を実施する」）、接続詞の連続、冗長表現。 |
| 改善アイデア | 診断から「理由（`documentation`）→ 影響 → 候補」をインスペクタで提示（§3）。形態素解析ベースの述語推定へ移行（`sentence-complexity.ts` の既知課題）。 |

### 1.3 構文負荷（Syntactic / structural load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 文の長さ、節の入れ子、修飾の係り先、括弧・挿入句の追跡にかかる負荷。 |
| 根拠 | 既存実装は明確に「形態素解析なしの暫定推定・校正診断ではない」（`src/core/metrics/sentence-complexity.ts` 冒頭）（**C**）。文長と読解の関係は一般的だが、本 repo の重み `WEIGHTS`（長さ 0.05/文字、読点 0.8、述語 1.5、節 1.2、括弧 0.6）と閾値（2 / 4.5 / 7）は経験的初期値で校正未実施（**U**）。 |
| 計算可能プロキシ | ① `scoreSentenceComplexity(text)` の `score` / `level` と `factorAverages`（`length`, `commaCount`, `predicateCount`, `clauseCount`, `parenthesisCount`）② 文長実測（`style/sentence-length` は textlint 側で既定上限 100 文字のマニフェスト）③ `style/nested-clause`（節マーカー 3 個以上）④ `brackets` 系タイポグラフィ診断 ⑤ `style/noun-chain-morph` / `style/max-kanji-continuous-length` ⑥ `style/sentence-split` の分割候補数 ⑦ `comma-count` 系ルールの診断 ⑧ `morphTokens` による文ごとの述語数（将来の精密化候補）。 |
| 高い原因 | 一文に複数述語、条件・理由節の連鎖、括弧内補足の多層化、読点過多、名詞連鎖。 |
| 改善アイデア | ガターのヒートマップを非色覚依存にし、行単位ではなく文単位のレベルをインスペクタで説明（§2）。「複雑な文」上位 3 件をクリックでエディタの該当範囲へジャンプ。分割候補（`sentence-split`）を差分付きで提示。 |

### 1.4 記憶・参照負荷（Memory / reference load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 指示語・略語・専門用語・既出内容の参照先を保持・照合する負荷。 |
| 根拠 | 照応・先行詞の処理負荷は読解研究の一般的枠組み（**B**）。本 repo の `style/unresolved-reference` と `style/ambiguous-subject` は「文書先頭/末尾」「特定の心理述語」に限定した決定的ヒューリスティック（**C**）で、実際の係り受けは判定しない（**U**）。 |
| 計算可能プロキシ | ① `style/unresolved-reference`（上記・以下等の参照先なし）② `style/ambiguous-subject`（二重主語）③ `style/excessive-abbreviation` の段落内未定義略語数 ④ `wording/terminology`（用語混在、mixed-terminology）⑤ `style/duplicate-sentence` / `style/repeated-phrase` ⑥ 参照語から直前の内容までの距離（`start` と直前見出し/段落のオフセット差。未実装の派生指標）⑦ 文書の `documentMetrics`（文数・段落数・行数。`appState.documentMetrics()`）⑧ `style/noun-chain-morph` による名詞句の区切りにくさ。 |
| 高い原因 | 指示語の多用、初出定義のない略語、用語表記の揺れ、長文での参照先の遠隔化、同じ主張の反復。 |
| 改善アイデア | 参照先候補の強調は係り受け解析が必要なため Phase 3 以降（Optional Provider）。まずは略語の初出定義・用語集登録への導線（既存の「この表記を許可」と同じ操作パターン）と、参照先が見つからない箇所のジャンプを整備。 |

### 1.5 情報密度（Information density）

| 項目 | 内容 |
| --- | --- |
| 定義 | 単位文・単位段落あたりに詰め込まれた情報要素の多さ。一文・一段落に論点がいくつ入るか。 |
| 根拠 | 「一つの段落に完結文が 5 文を超える」等はプロジェクト独自の目安（**C**）。読みやすさとの因果は **U**。 |
| 計算可能プロキシ | ① `style/paragraph-density`（idle tier、段落内完結文の既定上限 5、検出時はメッセージに実文数）② `style/sentence-length` と `scoreSentenceComplexity` の `length` ③ `style/enumeration-list`（箇条書き候補）④ `style/noun-chain-morph` ⑤ 段落あたり文字数（`documentMetrics` + 自前集計）⑥ `morphTokens` の内容語率（名詞+動詞+形容詞）/全トークン、および記号・助詞率 ⑦ `wording/redundancy` 等の冗長表現（情報量に対するノイズ）。 |
| 高い原因 | 長大な段落、読点で接続された複数論点、列挙の散文化、補足の過多。 |
| 改善アイデア | 箇条書き候補・文分割候補を差分付きで提示。段落密度の検出を「情報密度が高い」と断定せず、ホバー/インスペクタで「完結文◯文（目安5）」と根拠を表示。 |

### 1.6 論理負荷（Logical load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 主張・条件・根拠・結論の関係を追う負荷。矛盾や未確定要件の検出も含む。 |
| 根拠 | 論理構造の自動評価は意味理解が必要で、本 repo のルールは表層パターン検出に限定（**C**）。論理の正しさそのものは **U**（判定しない）。 |
| 計算可能プロキシ | ① `style/weak-specification`（「適切に」「必要に応じて」「基本的に」等）② `style/unclear-requirement`（「要検討」「予定」「可能性がある」等）③ `style/reversed-number-range` / `style/reversed-date-range`（数値・日付範囲の矛盾）④ `style/mixed-tone` / `style/cross-paragraph-tone`（文体混在）⑤ `style/consecutive-conjunction` / `style/additive-conjunction-density` / `style/mixed-conjunction-density` ⑥ `style/missing-terminal-period` ⑦ `markdown/list-count-mismatch` ⑧ 段落順序・見出し構造の整合（`markdown/duplicate-heading`、`markdown/unclosed-code-fence` 等の構造ルール）。 |
| 高い原因 | 曖昧な要求語、未確定の予定表現、根拠のない接続詞の多用、範囲指定の矛盾、文体・敬体の揺れ。 |
| 改善アイデア | 矛盾検出（範囲・日付）を優先的に警告として維持。曖昧要求は「書き手が決めるべき点」としてインスペクタで理由を提示し、自動修正しない。文間の論理関係（因果・対比）の自動判定は **U** のため対象外。 |

### 1.7 文脈負荷（Contextual load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 読み手・用途・文書種別・既知情報・会話の相手といった文脈を推測して読む負荷。書き手と読み手の前提差も含む。 |
| 根拠 | 文脈依存性は語用論・談話研究の中心概念（**B**）だが、自動計測は **U**。既存の `style/ambiguous-subject` 等は一部の表層型のみ。`CommunicationReviewDialog` / ビジネス文書構造ルール等の文脈別ルールはあるが、文脈負荷の数値化は未検証。 |
| 計算可能プロキシ | ① `style/ambiguous-subject` ② `style/unresolved-reference` ③ `style/mixed-tone` / `style/cross-paragraph-tone` ④ `wording/terminology`（用語集未登録の揺れ）⑤ `documentType`（`markdown`/`text`）や `business-document-structure` 等のオプトイン診断の有効/無効 ⑥ 文書内の見出し数・段落数・初出略語（`excessive-abbreviation`）⑦ 共有用語集（`settings` の terminology）との不一致件数。 |
| 高い原因 | 読者像・場面の説明不足、用語の定義なし、チャネル・敬体の不一致。 |
| 改善アイデア | 文書タイプや宛先に応じたプリセット（general/technical/strict/business）を可視化し、いま有効なプリセットと診断の対応をダッシュボードに明記。文脈の自動推定は **しない**。必要ならユーザー入力（文書種別・読者）をオプトインで受け取る。 |

### 1.8 視覚負荷（Visual / interface load）

| 項目 | 内容 |
| --- | --- |
| 定義 | 画面・配色・レイアウト・診断の同時表示数によって編集者に生じる外因的負荷。文章内容ではなく **ツール側の負荷**。 |
| 根拠 | 色だけに意味を持たせないこと、コントラスト、キーボード操作、名前・役割・値は WCAG 2.2 の達成基準（1.4.1 Use of Color、1.4.3 Contrast (Minimum)、1.4.11 Non-text Contrast、2.1.1 Keyboard、4.1.2 Name, Role, Value、4.1.3 Status Messages 等）（**A**）。限られた作業記憶に同時提示を詰め込まないことは認知負荷理論と整合（**B**）。 |
| 計算可能プロキシ（既存 UI の実測値） | ① 可視診断件数 `appState.diagnostics().length` / 1,000 文字（`filteredDiagnostics` はフィルタ後）② 同時に表示される色分けチャネル数: 現在 (a) 複雑度バー 4 色（`MetricsDashboard.tsx` の `.bar.simple/moderate/complex/very-complex`）、(b) ガターのレベル背景色（`complexity-gutter.css`）、(c) 品詞ハイライト 9 色（`pos-highlight.ts` の `POS_CLASSES`）、(d) 重症度バッジ（ただしアイコン＋ラベルあり）、(e) スメルバッジ（テキストあり）③ ダッシュボードの常時表示セクション数（現行 5）④ 複雑度バーの更新遅延 500ms（ダッシュボード）と 300ms（エディタ）の二重計算 ⑤ フォーカス可能要素・ARIA ラベル有無。 |
| 現行実装の具体的な問題点（コード確認済み） | (1) `complexity-gutter.ts` の `ComplexityMarker.toDOM()` は空のテキストノードを返し、レベル用クラス（`cm-complexity-simple` 等）をどこからも付与していない。`src/styles/complexity-gutter.css` のレベル別セレクタは現状一致せず、ガターの色分けは実質機能していない。仮に付与しても 6px 幅の色のみで非色覚・スクリーンリーダー経路がない。(2) `MetricsDashboard.tsx` の複雑度バーは色のみの div で `aria-label` 等がなく、下の件数表示（Simple/Moderate/Complex/Very Complex）だけが非色の手がかり。ラベルが英語で他 UI と不統一。(3)「全体評価 / リーダビリティ」は平均複雑度の逆数による 0–100 の暫定値だが、数値の近くに「暫定」の表示がなく誤読リスクがある（`MetricsDashboard.tsx` の `overallReadability`、画面注記は「平均複雑度の逆数ベース（暫定）」のみ）。(4) 複雑度の全文化計算が `EditorPane.tsx`（300ms デバウンス）と `MetricsDashboard.tsx`（500ms デバウンス）の 2 箇所で独立に実行される。(5) ガターは 1 行に複数文があると最大スコアの 1 レベルだけを表示（既知の制約、ロードマップ記載）。 |
| 高い原因 | 色だけのエンコード、同時に見える指標・色・診断の多さ、二重計算によるちらつき・更新遅延、ラベルの言語不統一、暫定値の断定表示。 |
| 改善アイデア | §2 の段階的開示。レベルを色＋形/文字（例: `低/中/高/要確認` の記号やドット数）で区別。バーに `role="img"` と日本語 `aria-label`、数値の近くに「暫定」バッジ。計算を 1 系統に統合。 |

### 次元サマリ

| 次元 | 主な既存シグナル | 根拠レベル | 現状 |
| --- | --- | --- | --- |
| 語彙負荷 | simple-ppdb, max-kanji-continuous-length, excessive-abbreviation, non-joyo-kanji, noun-chain-morph, トークン品詞比 | B / C / U | 部分的（診断はあるが集約なし） |
| 文法負荷 | 敬語・助詞・名詞化・冗長・接続詞系診断、predicateCount | C | 部分的 |
| 構文負荷 | sentence-complexity（score/factors）、sentence-length、nested-clause、sentence-split | C / U | 実装済みだが暫定・校正未実施 |
| 記憶・参照負荷 | unresolved-reference, ambiguous-subject, excessive-abbreviation, terminology, duplicate-sentence | C / U | 一部の表層型のみ |
| 情報密度 | paragraph-density, sentence-length, enumeration-list, noun-chain-morph | C | 部分的 |
| 論理負荷 | weak-specification, unclear-requirement, reversed-range, tone, conjunction | C / U | 表層パターンのみ |
| 文脈負荷 | ambiguous-subject, unresolved-reference, tone, terminology, 文書種別・プリセット | B / C / U | 自動計測は限定的 |
| 視覚負荷 | 診断件数、色チャネル数、セクション数、二重計算 | A / B | 改善余地大（§2） |

---

## 2. 可視化アプローチの比較と UI 提案

### 2.1 比較

| アプローチ | 強み | 弱み / リスク | 色以外のチャネル | アクセシビリティ | 既存実装との整合 | 判定 |
| --- | --- | --- | --- | --- | --- | --- |
| Gutter ヒートマップ（`complexity-gutter.ts`） | スクロール位置と対応、視線移動が少ない、行単位で一覧できる | 現状クラス未付与で機能せず。色のみ・幅 6px・1 行 1 レベル・文単位不可・スクリーンリーダー不可 | なし（要追加） | 低（改善必須） | 既存 | **P0 で修正**。色＋記号＋`title`/行クラス、文単位はインスペクタで補完 |
| インライン下線・波線 + 診断ポップオーバー（既存 CM lint） | 該当箇所と直接対応、文脈を保てる | 指摘が多いと本文が装飾過多、複数ルールの重なり、hover 依存 | 重症度アイコン・メッセージあり | 中〜高（lint gutter と併用） | 既存（`setDiagnostics`） | 維持。複雑性の文単位表示に流用可 |
| マージンバッジ / 行番号横のマーク | 非色の形・数で表現しやすい | 行番号表示 OFF 時に衝突、情報量が多いとノイズ | 形・数字 | 高（ラベル次第） | 部分的 | P1 でガターと併設検討 |
| ダッシュボード集計（`MetricsDashboard.tsx`） | 文書全体の傾向・内訳・上位文が見える、フィルタ連携 | 常時 5 セクション表示で画面を占有、色のみバー、暫定値の断定表示、更新 500ms | 件数・テキストラベルあり（一部英語） | 中 | 既存 | **P0 で非色・aria・暫定表示を修正**、詳細は折りたたみへ |
| 診断リスト（`DiagnosticsPanel.tsx`） | severity アイコン＋ラベル、スメルフィルタ、Safe Fix 一括、差分プレビュー | 1 件あたりの説明が message のみ、理由・影響・確信度・期待効果がない、`documentation` 未表示 | アイコン・ラベル・テキスト | 高（既存は良好） | 既存 | **P0/P1 でインスペクタ拡張**（§3） |
| 診断インスペクタ（選択時展開） | 問題→理由→影響→候補→差分→効果→リスク→確信度を 1 箇所に集約、段階的開示 | 実装・メタデータ整備が必要 | 全項目テキスト | 高（キーボード・`details`） | 新規（`DiagnosticsPanel` 内に追加） | **P1 採用** |
| 文書全体の認知負荷プロファイル（次元別サマリ） | 8 次元のうち上位の弱点を俯瞰、改善前後の差分比較 | プロキシの妥当性が未検証、数値の誤読リスク | ラベル＋数値＋形 | 高 | 新規（`MetricsDashboard` 内） | **P1 採用**。暫定表示必須 |
| ステータスバー / ヘッダチップ（既存 NLP チップ） | 常時見えるが邪魔にならない | 詳細は別パネルが必要 | テキスト＋ドット | 中（`aria-live` あり） | 既存パターン | 補助として採用可 |

### 2.2 段階的開示（Progressive disclosure）の具体案

既存 3 コンポーネントを壊さず、情報階層を 4 段にする。

- **L0（常時・最小）**: ガターの非色マーカー＋複雑度バーの数値（既存）。「要確認」レベルの行に記号（例: `!` や `▲`、色だけに依存しない）と `title`／行クラス。スクリーンリーダー向けには既存の CodeMirror lint（診断リスト）を正とし、ガターは `aria-hidden` の装飾に留める。
- **L1（ダッシュボードの要約）**: 既存 5 セクションは維持しつつ、複雑度バーに日本語 `aria-label` と凡例（色＋形＋語）、「全体評価」の数値横に `暫定` バッジ。詳細（因子平均・上位文）は `<details>` で初期折りたたみ可。
- **L2（選択時インスペクタ）**: `DiagnosticsPanel` の各診断項目内に `<details>` または選択パネルで §3 の 8 項目を表示。追加の色は使わず、severity と同じ「アイコン＋ラベル」方式。
- **L3（比較）**: 改善候補選択時に `DiffPreview`（既存）＋「期待効果（推定）」の差分（例: 文スコア 7.2 → 4.1、指摘 1 → 0。推定であることを明記）。全体評価の差分も同様に暫定表示。

### 2.3 アクセシビリティ要件（WCAG 2.2 基準・A）

- **1.4.1 Use of Color**: レベル・重症度・状態は必ず色以外（文字・アイコン・形・下線・`aria-label`）でも区別。
- **1.4.3 / 1.4.11**: テキストおよび UI 部品・グラフィックのコントラスト。`complexity-gutter.css` の既存 4 色は薄い背景に 6px 幅なので、記号を併用しコントラストを再確認。
- **2.1.1 Keyboard / 2.4.7 Focus Visible**: ダッシュボードのスメル行（既に `<button>`）、診断項目、インスペクタの `<summary>` はキーボード操作可能に。診断項目の `div onClick` は既存だが、フォーカス可能要素・キー操作の追加を検討（インスペクタ開閉は `button`/`summary` を使う）。
- **4.1.2 Name, Role, Value**: 複雑度バーは `role="img"`＋日本語 `aria-label`、または各レベルをテキスト付きリストで提示。フィルタ状態は既存 `aria-pressed` / `aria-selected` を踏襲。
- **4.1.3 Status Messages**: 再計算完了やフィルタ件数変化を `aria-live="polite"`（既存の `Toasts`・`StatusBar` と同様）で通知可能に。ただし連続入力中の過剰通知は避け、確定後のみ。
- **1.4.13 Content on Hover or Focus**: `title` 頼みにしない（`title` はキーボード・タッチ・SR で不安定）。重要情報は可視テキストまたはフォーカスで開く要素に置く。

### 2.4 実装の当てはめ（具体ファイル）

| 変更案 | ファイル | 内容 |
| --- | --- | --- |
| Gutter のレベル付与と非色マーカー | `src/editor/complexity-gutter.ts`, `src/styles/complexity-gutter.css` | 行ごとにレベルクラスを付与（例: gutter の `lineMarker` が返す DOM にレベルを反映、または行装飾クラス併用）。記号・幅・コントラストを追加。`updateComplexity` の計算結果を共有 signal 化してダッシュボードと二重計算しない。 |
| ダッシュボードの非色化・日本語化・暫定表示 | `src/components/MetricsDashboard.tsx`, `src/styles/metrics-dashboard.css` | バーに `aria-label`／凡例、レベル名を日本語併記。`overallReadability` に `暫定` バッジ。詳細セクションを折りたたみ可。 |
| 認知負荷プロファイル節 | 新規 `src/core/metrics/cognitive-load.ts`（純粋関数）＋ `MetricsDashboard.tsx` | 8 次元のうち算出可能なものだけを `{ dimension, score, level, signals[], missing[] }` で返す。重み・正規化は暫定。未算出次元は `Unknown` と明示。 |
| インスペクタ | `src/components/DiagnosticsPanel.tsx`, 新規 `src/core/diagnostics/inspector-model.ts`（純粋関数） | §3 の導出ロジック。既存 `DiffPreview` を再利用。`Diagnostic` 型は変更しない。 |

データフローは `appState.documentText()` ＋ `appState.diagnostics()` ＋ `morphTokens()` を入力にした純粋関数とし、500ms 前後で 1 回だけ再計算する（既存の IME 配慮・revision ゲートに従う）。新規依存パッケージは不要。

---

## 3. 診断インスペクタの内容モデル

### 3.1 表示項目と導出

既存 `Diagnostic` だけで導出できるものと、静的なルール／スメル・メタデータ表が必要なものを分ける。**v1 では `Diagnostic` 型を変更せず**、`ruleId`・スメル ID・`fixKind` をキーにした読み取り専用メタデータで補う。

| 項目 | 表示内容 | 既存フィールドからの導出 | 不足時の扱い |
| --- | --- | --- | --- |
| **問題（Problem）** | 何が指摘されたか（見出し＋該当抜粋） | `message`、`ruleId`、`severity`、`:start`–`:end` の原文抜粋、`line`/`column`、`source` | 常に取得可能 |
| **理由（Reason）** | なぜ検出されたか（ルールの基準・限界） | `documentation`（`Diagnostic.documentation` は型に存在するが `DiagnosticsPanel` では未表示）。未設定時はルールマニフェストの `description`／`PROSE_SMELL_META[smell].description` | どれも無ければ「説明なし（ルール ID を表示）」 |
| **読者への影響（Reader Impact）** | 読み手にどう負担がかかるか | スメル ID → 影響文＋対応次元（§1）の静的マップ。例: `long-sentence` →「一文が長く、情報が詰め込まれています（構文負荷・情報密度）」 | マップに無いルールは影響を表示しない（推測で書かない） |
| **改善候補（Candidates）** | 置換・削除・分割などの候補 | `fixCandidates(d)`（`replacement` + `alternatives`）。`fixKind` が `none` なら非表示 | 候補なし時は「候補なし。確認のための指摘です」 |
| **差分（Diff）** | 候補ごとの変更前後 | `documentText().slice(d.start, d.end)` と選択候補に `diffTexts()`（既存 `DiffPreview`、`<del>`/`<ins>`） | 候補なしなら非表示 |
| **期待効果（Expected Effect）** | 適用後に何がどう変わるか（推定） | 局所再計算: 対象文/段落だけ `scoreSentenceComplexity`・診断ルール・スメル件数を before/after で計算し差分表示（例: 複雑度 7.2→4.1、指摘 1→0）。全文ダッシュボードは再計算しない | 算出不能なら `—`。必ず「推定」と表示し、実測の改善とは書かない |
| **意味変化リスク（Semantic-change risk）** | 意味が変わる危険度 | `fixKind`: `safe` →「低（表記の機械的修正）」、`suggestion` →「要確認（文脈で意味が変わりうる）」、`none` →「適用不可（参考情報）」。加えてルール種別メタデータ（例: 言い換え・文分割・名詞化の修正は内容語を変えうる →「要確認」以上） | デフォルトは「要確認」。`safe` 以外を「低」と表示しない |
| **確信度（Confidence）** | 指摘の確かさの目安 | **統計的な確率ではない**。ルール実装種別と固定コーパス有無から段階ラベルを導出する暫定指標（下表）。`source`（core/textlint/user）も併記 | コーパス未整備ルールは「未評価」。数値％は表示しない |

### 3.2 確信度ラベルの暫定導出（v1）

| ルールの性質 | 例 | ラベル案 |
| --- | --- | --- |
| 機械的・決定的で固定コーパスで exact-span 検証済み | `wording/double-honorific`, `wording/redundancy` 等（`japanese-quality-v2.json` の 10 ルール） | `高（決定的・回帰コーパスあり）` |
| 決定的だが表層ヒューリスティックで限界あり | `style/nested-clause`, `style/ambiguous-subject`, `style/unresolved-reference`, `style/weak-specification` | `中（ヒューリスティック・限定的パターン）` |
| 形態素解析・辞書（NLP）依存、または統計的候補 | `wording/simple-ppdb`, `style/enumeration-list`, `style/noun-chain-morph`, `wording/particle-repetition-morph` | `中（辞書・形態素解析依存）`、コーパス未整備なら `未評価` 併記 |
| textlint アダプタ経由（外部ルール） | `style/sentence-length`, `typography/nfd`, `typography/hankaku-kana` | ルールの性質に応じて `中`／`未評価` |
| 複雑度スコア（診断ではない） | `scoreSentenceComplexity` | 「参考指標（校正診断ではない）」と明記 |

運用ルール:
- 確信度は **編集者向けの優先順位付けの目安**。コーパスの Precision/Recall 実測値を表示できるようになったルールから数値（例「合成コーパス FP 0/12 例」）に置き換える。
- 「高」でも実文書の精度保証ではない旨をフッターに常時注記（既存方針: 合成コーパス ≠ 実世界精度）。
- ルールメタデータは既存の `PROSE_SMELL_META`（`src/core/rules/smell-mapping.ts`）と同様に静的表として管理し、ルール ID の追加時にテストで網羅性を検査する。

### 3.3 インスペクタの表示順とデフォルト状態

1. **問題**（常時）→ 2. **理由**（常時）→ 3. **読者への影響**（あれば）→ 4. **候補＋差分**（あれば。候補ピッカーと同じ選択状態を共有）→ 5. **期待効果（推定）**（折りたたみ `details`、初期閉）→ 6. **意味変化リスク**（候補の近くに常時、テキストバッジ）→ 7. **確信度**（メタ行、常時）。

既存の `AlternativePicker` の `selectedIndex` をインスペクタ側の差分・期待効果と共有すれば、候補切替に追従する（現行の `DiffPreview` 追従と同じ考え方）。`documentation` は現状どこにも表示されていないため、表示するだけで説明性が上がる。

---

## 4. 評価・ベンチマーク設計

### 4.1 検出品質: Precision / Recall / F1

- 既存 `tests/corpus/scorer.ts` の **exact-span multiset** 方式を正とする（`ruleId` + UTF-16 `start`/`end` が一致したものだけ TP。重複予測は FP。分母 0 は `null` で 100% にしない）。
- 追加: `metrics()` に `f1 = precision と recall がともに null でないとき 2PR/(P+R)、それ以外 null` を加える。`quality-summary.ts` のバケット（rule / genre / group / split）に F1 を含め、集計は TP/FP/FN の和から算出する。
- 既存テスト `japanese-writing-corpus.test.ts`（2 ルール）と `japanese-quality-v2.test.ts`（10 ルール）は `development`/`holdout` を分けているが、`holdout` は実装開発から独立した盲検ではない。数値を「実世界精度」と報告しない。
- 未カバールールは `未評価` とする（コーパスがないことを隠さない）。

### 4.2 正常文の誤検知コーパス（Normal-text false-positive corpus）

目的: 「指摘してはいけない自然な日本語」で FP を測る。既存コーパスは正例・負例を含むが、ルールごとに負例が少なく、特に **ヒューリスティック系の新ルール**（略語、漢字連続、名詞連鎖、段落密度、文体混在、日付・バージョン表記、見出し重複等）の FP リスクが未測定。

- **収集方針**: 自作の正常文（プライバシー安全）を基本に、ライセンス・出典を記録した公開文書・パブリックドメイン文章を追加。ユーザー文書は使わない。出典・ライセンス・取得日・前処理を各ケースに記録。
- **ジャンル**: 一般散文／技術文書（README・仕様書）／ビジネスメール・報告書／会議録／ニュース調／対話・口語／Markdown 構造物（表・コード・引用）／意図的な反復・引用。
- **設計**: 各ルール最低 20 件の負例（うち半分以上をホールドアウト）＋ルール横断の正常長文 10 文書。アノテーションは実装から独立に人手で「指摘すべきでない」を確認し、複数レビュアーの不一致を記録。
- **指標**: `negativeCaseFalseAlarmRate`（既存 `quality-summary.ts`）、FP 件数 / 1,000 文字、1 文書あたり FP 件数、ルール別 FP。合格基準はまず **ベースライン測定** を記録し、その後ルールごとに許容 FP 率を決める。合成回帰コーパスの FP=0 を実文書に流用しない。
- **レポート形式**: JSON（`schemaVersion`、`corpusId`、`commit`、`rows`。原文は含めない）。メトリクスは perRule / perGenre / perSplit。

### 4.3 範囲精度（Range accuracy）

- **exact span**: 既存どおり `ruleId` + start/end 完全一致のみ TP。
- **境界監査**: `line`/`column` と `start` の整合（行頭オフセット + 1 始まり列）、UTF-16 サロゲートペア（emoji）を跨ぐ場合の範囲妥当性、マスク領域（コード・URL・引用・HTML コメント）除外、同一文書内複数出現の `occurrence` 解決（`nthSpan` と独立に再計算）。
- **重なり**: 部分重複は exact-span では FP+FN になる。参考値として「overlap recall（予測が gold と 1 文字以上重なる率）」を別枠で出す（合否には使わない）。
- **不変条件テスト**（既存を踏襲）: gold ラベルは実装出力から生成しない、ID 一意、正例・負例の両方、span が文書範囲内、gold 重複なし、`tests/corpus/scorer.ts` 自体の単体テストで重複 FP を確認。
- **診断位置以外**: クリックジャンプ先が同じ範囲を選択することの E2E（既存 `jumpToDiagnostic` の回帰）。

### 4.4 言い換え・修正の安全と意味保持チェックリスト

既存の安全原則（`phase5e-redundancy-safety`、`fixKind` 3 層、Safe Fix は文脈非依存）に沿った合否チェック。各候補（`replacement` / `alternatives`）に対して実施。

| # | チェック項目 | 判定 |
| --- | --- | --- |
| 1 | `fixKind !== 'safe'` の候補が自動適用・一括 Safe Fix に混入しない（`planSafeFixes` は `safe` のみ） | 必須 |
| 2 | 引用（「」『』）、Markdown blockquote、コード・URL・HTML コメント内を書き換えない（マスク済み範囲） | 必須 |
| 3 | 数値・単位・日付・バージョン・型番・パーセントが変わらない（全角/半角の意図的変換を除く） | 必須 |
| 4 | 否定（ない・未〜・非〜）の有無が変わらない | 必須 |
| 5 | 主語・目的語・格助詞の関係が壊れない（例: 「編集することができます」→「編集できます」は可、「予約をすることができます」→「予約をできます」は不可） | 必須 |
| 6 | 敬語レベル・文体（です/ます、だ/である）が不必要に変わらない | 必須 |
| 7 | 固有名詞・製品名・識別子・用語集登録語の一部だけを置換しない | 必須 |
| 8 | 並列構造・箇条書きの意味単位が保たれる（列挙の区切りを誤らない） | 必須 |
| 9 | 文分割・箇条書き化候補が文法的に完結し、後続節の係り先を壊さない（`style/sentence-split` の安全境界テストと同等） | 必須 |
| 10 | 候補に差分が表示され、意味変化リスクと確信度ラベルが付く | 必須 |
| 11 | 適用後に再リントされ、新しい診断・競合が表示される。Undo 可能 | 必須 |
| 12 | 言い換え（Simple PPDB）候補は出典・品詞フィルタ（固有名詞除外）・上位 3 件制限を守る | 必須 |
| 13 | 適用はユーザー明示操作のみ（Suggestion の自動適用なし）。Safe Fix 一括は表示中 `safe` のみ | 必須 |

自動チェック（数値・否定・用語集語・引用マスクの差分比較）＋人手レビュー（意味・自然さの 3 段階: 保持 / 軽微 / 要修正）を併用し、結果をルール・候補種別ごとに集計する。意味保持の自動判定は **U** とし、LLM 評価はコア外の任意・オプトインに留める。

### 4.5 認知負荷ユーザー評価（Cognitive-load user eval）

- **目的**: プロキシ（複雑度スコア等）が実際の読解・修正作業を改善するか、逆に診断・色・数値が外因的負荷を増やしていないかを確認する。
- **被験者内比較（A/B）**: 現行 UI vs 改善 UI（非色マーカー＋段階的開示＋インスペクタ）。同一参加者に別文書・別順序（カウンターバランス）。
- **課題**:
  1. 読解課題: 文書を読み、内容理解クイズ（事実・推論・主旨）に回答。理解度・読了時間を測る。
  2. 修正課題: 「読みにくい箇所を 3 つ修正せよ」等。最初の妥当な修正までの時間（time-to-first-fix）、修正受諾率、誤修正（意味変化）率、Undo 回数。
  3. 探索課題: 指定スメルの診断にたどり着く時間・クリック数・キーボードのみでの完了可否。
- **主観指標**: NASA-TLX（作業負荷）、SUS（使いやすさ）等の既存尺度（**B**: 尺度は広く使われるが本 repo で運用検証なし）。自由記述で「どの表示が邪魔だったか」。
- **アクセシビリティ**: スクリーンリーダー（NVDA/VoiceOver 等）とキーボードのみの参加者を含める。色覚特性を考慮した表示確認（グレースケール変換での識別）。
- **サンプル・倫理**: パイロットは少数（目安 5–8 名、統計的検定はしない）。本評価は **U**（効果量不明）。同意取得、文書は自作の合成文書のみ、結果はローカル集計・原文非保存・テレメトリ送信なし。
- **分析**: 中央値と IQR、被験者内差分。有意差の主張はサンプル設計後に限定。

### 4.6 性能目標（Performance targets）

現状の計測範囲（正確に）:
- `scripts/benchmark-analysis.ts`: 独自ルールの CPU 実行のみ（`context` / `fast` / `deep-own` / `idle` / `all-own-fresh` / `all-own-shared`）。合成 4 ワークロード × 1k/10k/50k/100k UTF-16、warmup 2・反復 5、nearest-rank p50/p95/p99。**ブラウザ入力遅延ではない**。
- `src/dev/worker-benchmark.ts`（`dev/benchmark.html`）: 実 Worker 往復（`roundTripMs`, `workerDurationMs`, `perTierRoundTrip`, `coldStartMs`）。5 サンプルの p99 は不安定と明記。
- 未計測: キー入力〜描画（INP / Event Timing）、Long Tasks、複雑度計算のメインスレッド占有、メモリ、モバイル端末。

目標案（**初期の内部予算。実測ベースライン確定後に確定し、共有 CI の ms ハードゲートにはしない**）:

| 指標 | 対象 | 初期目標案 | 根拠・備考 |
| --- | --- | --- | --- |
| 入力ハンドラ同期処理 p95 | 任意のキー入力（1k〜50k 文書） | < 16 ms（1 フレーム） | 入力中のジャンク回避。計測は PerformanceObserver / Playwright |
| Long Task（>50 ms） | 入力中のメインスレッド | 入力停止後 300ms 以内に解消、連続発生なし | Web Vitals 系の考え方（A/B）。複雑度計算の Worker 化・デバウンス統合が前提 |
| Fast tier 診断の表示 p95 | 入力停止後 | ≤ 300 ms（デバウンス 100ms 込み、1k〜10k） | `lint-controller.ts` の `TIER1_DELAY_MS = 100` と整合 |
| 複雑度ヒートマップ／ダッシュボード更新 p95 | 入力停止後（1k〜10k） | ≤ 500 ms（現行 300ms/500ms の二重計算を統合後） | 統合により体感遅延を悪化させない |
| NLP 診断反映 p95 | ライセンス同意済み・1k〜10k | ≤ 2,500 ms（デバウンス 1,500ms 込み） | 現行 `NLP_DEBOUNCE_MS = 1500` |
| 100k 文字文書の Worker 往復 p95 | 合成ワークロード | ベースライン比 +20% 以内 | 絶対値は端末依存のため相対比較 |
| メモリ | 100k 文字、複雑度＋診断 | ベースライン比で増加なし | 計測手法は要確立（`performance.memory` は限定） |

注: `roundTripMs` と `workerDurationMs` の差を「転送時間」と解釈しない（既存仕様の注意）。p99 は十分な反復（目標 30 以上、確定はさらに多く）を取る。CI では既存 `bench:smoke` の例外なし実行と単体テストのみを品質ゲートにする。

### 4.7 ベンチマークランナー計画

| ランナー | 配置案 | 入力 | 出力 | 備考 |
| --- | --- | --- | --- | --- |
| コーパス品質レポート | `scripts/benchmark-quality.ts`（新規案） | `tests/corpus/*.json` | JSON: perRule/perGenre/perSplit の TP/FP/FN/P/R/F1、negativeCaseFalseAlarmRate、FP/1k 文字 | 既存 `scorer.ts`/`quality-summary.ts` を再利用。原文は出力しない |
| 認知負荷プロキシ評価 | `scripts/benchmark-cognitive-load.ts`（新規案） | 合成文書セット（正常・高密度・長文・入れ子・参照なし） | 次元別スコア分布、ルール別発火率、誤発火（正常文で高スコアになる率） | スコアの校正・回帰検出用。`createWorkload` を拡張 |
| CPU ルール実行 | 既存 `scripts/benchmark-analysis.ts` | 4 ワークロード × 4 長さ | 既存 JSON schema v1 | `stage` に必要なら cognitive-load 計算段階を追加（後方互換） |
| ブラウザ Worker RTT | 既存 `dev/benchmark.html` + `src/dev/worker-benchmark.ts` | prose/markdown 等 | 既存 JSON | 変更なし |
| 入力応答（E2E） | `e2e/performance.spec.ts`（新規案、dev サーバー限定・ローカル実行） | 合成文書をタイプ/貼付 | Long Task 数、keydown→描画、Fast 診断表示時間、複雑度更新時間 | 共有 CI では計測せず smoke のみ |
| ユーザー評価 | 手順書（`docs/research/` 配下に追記） | 合成文書セット | 集計表（ローカル） | 外部送信なし |

### 4.8 ベースライン測定手順

1. **固定**: 対象 commit SHA、OS、ブラウザ版、CPU、電源設定、拡張機能なし、タブは 1 つ、開発サーバーのみ（`dev/benchmark.html` は Vite 開発専用）。
2. **合成入力を作成**: `tests/performance/workloads.ts` の `createWorkload` と新規認知負荷ワークロード。ユーザー文書は使わない。
3. **ウォームアップ**: CPU ベンチは 2 回、ブラウザ Worker は規定回数。JIT・辞書ロードの初回を別途 `coldStartMs` として記録。
4. **反復**: CPU ベンチは既定 5 回。ブラウザ計測は p95 用に最低 30 サンプル（p99 はさらに多い反復が必要、既存 5 回の p99 は参考値）。同一条件で 3 セッション実施し中央値を採用。
5. **記録**: JSON を `--json` で保存（合成文のみ、環境情報含む）。変更前後で同一マシン・同一条件で比較し、差分（絶対値と %）を記録。CI は緑だが ms 固定ゲートは設けない。
6. **品質コーパスのベースライン**: 既存 3 コーパスの perRule Precision/Recall/F1 と正常文コーパスの FP 率を同一形式で保存。ルール追加時は比較表を更新。
7. **ユーザー評価**: 手順書に沿ってパイロット実施、結果と限界（サンプル数・盲検性なし）を明記。

---

## 5. 優先度付きアクションバックログ

| # | 優先 | 作業 | 変更対象 | 完了条件（受け入れ） |
| --- | --- | --- | --- | --- |
| 1 | **P0** | 複雑度ガターのレベルクラス付与と非色化（現状 CSS 未一致のバグ修正含む） | `src/editor/complexity-gutter.ts`, `src/styles/complexity-gutter.css`, `e2e/schneewrite-poc.spec.ts` | ガター要素にレベルクラスが付き、色以外の記号/属性でも区別。E2E で確認。キーボード・SR は診断リストを正とする |
| 2 | **P0** | 複雑度計算の一本化（EditorPane 300ms と Dashboard 500ms の二重計算解消） | `src/components/EditorPane.tsx`, `src/components/MetricsDashboard.tsx`, 共有 memo/純関数 | 同じ入力に対し `scoreSentenceComplexity` が 1 回だけ実行され、両 UI が同時更新。既存 e2e が通る |
| 3 | **P0** | ダッシュボードの非色・日本語ラベル・`aria`・「暫定」表示 | `src/components/MetricsDashboard.tsx`, `src/styles/metrics-dashboard.css` | バーに `aria-label`／凡例、レベル名日本語併記、「全体評価」に暫定バッジ。色を外しても意味が読める |
| 4 | **P0** | スコアラーに F1 追加とテスト | `tests/corpus/scorer.ts`, `tests/corpus/japanese-writing-corpus.test.ts`, `tests/corpus/japanese-quality-v2.test.ts` | `f1` が null 含みで正しく計算され、バケット集計に反映。既存テストの TP/FP/FN 不変 |
| 5 | **P0** | 正常文 FP コーパス v1（高リスクなヒューリスティック系ルール中心、負例中心・出典記録） | `tests/corpus/normal-text-v1.json`（新規案）, テスト、`quality-summary.ts` 活用 | ルール横断で負例 ≥ 100 件・長文 10 件。FP 件数 / 1k 文字と負例誤警報率を JSON レポート。実装出力から gold を生成しない |
| 6 | **P0** | インスペクタのモデル関数と `documentation` 表示 | 新規 `src/core/diagnostics/inspector-model.ts`, `src/components/DiagnosticsPanel.tsx` | 問題・理由・候補・差分・意味変化リスク・確信度を表示。`Diagnostic` 型は非変更。単体テストで導出を固定 |
| 7 | **P1** | 認知負荷プロファイルの純関数とダッシュボード統合（段階的開示） | 新規 `src/core/metrics/cognitive-load.ts`, `MetricsDashboard.tsx` | 8 次元のうち算出可能なものを `level`＋`signals` で返し、未算出は Unknown 表示。入力非破壊・決定的・空文書で 0/未算出。計算は 1 デバウンスのみ |
| 8 | **P1** | インスペクタの期待効果（局所 before/after）と差分追従 | `inspector-model.ts`, `DiagnosticsPanel.tsx` | 候補選択で差分と推定効果が更新。効果は「推定」と表示。全文再計算しない |
| 9 | **P1** | アクセシビリティ検証（キーボード・SR・コントラスト・グレースケール） | e2e / 手動チェックリスト | ダッシュボード・診断項目・インスペクタをキーボードのみで操作可能。WCAG 1.4.1/1.4.3/4.1.2 のチェック結果を記録 |
| 10 | **P1** | ブラウザ入力応答の E2E 計測とベースライン記録 | 新規 `e2e/performance.spec.ts`（ローカル実行）, 手順書 | Long Task・keydown→描画・診断表示時間を合成入力で測定し JSON 保存。CI は smoke のみ |
| 11 | **P1** | 認知負荷ユーザー評価のパイロット実施 | 手順書＋小規模実施 | A/B 各 1 セッション以上で課題時間・修正受諾率・NASA-TLX/SUS の集計。原文非収集、限界を明記 |
| 12 | **P2** | 述語推定・語彙指標の形態素解析ベース化（Lindera `morphTokens` 活用） | `sentence-complexity.ts` または新規 metrics、`cognitive-load.ts` | 実文書サンプルで暫定正規表現版との比較表を作成。精度が改善しなければ採用しない |
| 13 | **P2** | 修正候補の意味保持チェック自動化（数値・否定・用語集語・引用マスクの差分検出） | 新規チェックモジュール＋テスト | `fixCandidates` 各候補に対し §4.4 の必須項目を自動検査し、違反をテストで検出 |
| 14 | **P2** | 文書全体の変更前後比較（複雑度・スメル件数・認知負荷プロファイルの差分表示） | `MetricsDashboard.tsx`, スナップショット/履歴連携 | リファクタリング後の再計算で before/after 差分を表示（推定値と明記） |
| 15 | **P2** | 文脈・参照の高度化（係り受け解析は任意 Provider、コア外） | ロードマップ Phase 3 | コアのブラウザ完結・LLM 不使用を維持したまま、オプトインの Provider 境界で検討。未導入でも現行機能に影響なし |

### 実装時の制約（既存規約の確認）

- 自動修正は文脈非依存の `safe` のみ。Suggestion は明示操作（`quickFixCandidate` 等）で適用し、適用後に再リント。
- IME 変換中は診断・NLP を抑制（`imeComposing`）。古い revision/Worker 結果を適用しない（世代・revision ゲート）。
- Private Session / Local Library の保存境界を変更しない。今回の UX 改善で新しい永続データは不要（表示設定を足す場合も既存 `GlobalPreferences` の検証付き経路に従う）。
- 新しい外部依存・テレメトリ・ユーザー本文の送信は追加しない。ベンチマーク出力に原文を含めない。
- 既存テスト（unit・corpus・e2e）の数値・挙動を壊さない。ルール追加・変更時は `bun run lint`（tsc）、`bun run test`、`bun run build`、`bun run bench:smoke` を確認する。

---

## 付録: 参照した主な既存ファイル

- `src/core/metrics/sentence-complexity.ts`（スコア重み・閾値・因子・暫定推定）
- `src/core/metrics/prose-smells.ts`, `src/core/rules/smell-mapping.ts`（スメル集計・マッピング）
- `src/components/MetricsDashboard.tsx`, `src/styles/metrics-dashboard.css`
- `src/components/DiagnosticsPanel.tsx`（severity アイコン、AlternativePicker、DiffPreview）
- `src/editor/complexity-gutter.ts`, `src/styles/complexity-gutter.css`, `src/components/EditorPane.tsx`
- `src/core/rules/fast/*`（nested-clause, ambiguous-subject, unresolved-reference, paragraph-density, excessive-abbreviation, max-kanji-continuous-length, sentence-split, weak-specification, unclear-requirement 等）
- `scripts/benchmark-analysis.ts`, `tests/performance/workloads.ts`, `tests/performance/browser-worker-benchmark.test.ts`, `src/dev/worker-benchmark.ts`
- `tests/corpus/scorer.ts`, `tests/corpus/quality-summary.ts`, `tests/corpus/japanese-writing-corpus.test.ts`, `tests/corpus/japanese-quality-v2.test.ts`
- `e2e/schneewrite-poc.spec.ts`, `docs/vision/schneewrite-roadmap.md`
- 既存仕様: `docs/superpowers/specs/2026-10-21-phase3b-corpus-and-scoring.md`, `2026-10-22-phase5a-quality-evaluation.md`, `2026-10-22-phase5b-analysis-performance-baseline.md`, `2026-10-22-phase5e-redundancy-safety.md`, `2026-10-22-phase5g4-browser-worker-benchmark.md`
