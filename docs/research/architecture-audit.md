# Japanese Writing Toolkit / SchneeWrite アーキテクチャ監査

- **監査日**: 2026-12-26
- **基準コミット**: `026dea1` (`feat: flag unfinished markdown task items`)
- **対象**: `docs/vision/schneewrite-roadmap.md`、`docs/analysis-packs/*`、`docs/superpowers/specs/*`、`src/`、`tests/`、`dev/`、`scripts/`
- **検証範囲**: ソース静的読解と `bun run lint`（成功）。テスト全件は本監査では未実行。
- **ステータス凡例**: ✅ 実装済み（コード確認） / 🟡 一部実装・未配線 / ⬜ 未実装 / ❓ 実動作未検証
- **注意**: 監査中に他エージェントによる並行変更が作業ツリーに出現した（`MetricsDashboard.tsx`, `DiagnosticsPanel.tsx`, `metrics-dashboard.css`, `diagnostic-insight.ts`, `cognitive-load.ts` とそのテスト等、未コミット）。本監査は基準コミットと監査開始時のコードを主対象とし、並行変更は検証済み事実に含めない。本監査では報告書以外を変更していない。

---

## 1. 現行アーキテクチャ / サブシステムマップ

### 1.1 全体像（確認済み）

```text
SolidJS UI (src/app, src/components)
  ├─ CodeMirror 6 editor (src/editor)
  ├─ app-state signals (src/state/app-state.ts)
  ├─ lint-controller ──postMessage──> analysis.worker.ts
  │     └─ Fast/Deep/Idle: runOwnRules + lazy textlint adapter
  ├─ nlp-controller ──NlpWorkerClient──> nlp.worker.ts (Lindera WASM + OPFS IPADIC)
  │     └─ Simple PPDB / 列挙 / 助詞重複 / 名詞連鎖 → nlpDiagnostics
  ├─ actions (src/state/actions.ts): Formatter / Quick Fix / config / storage
  └─ workspace-runtime / document-controller / storage (IndexedDB v2 + memory fallback)

core 層 (SolidJS/CodeMirror/IndexedDB 非依存)
  ├─ types.ts / config/* / rules/* / engine/* / formatter/*
  ├─ analysis/* (Pack catalog / resolver / Profile 設定)
  ├─ nlp/* (型・位置変換・Worker プロトコル・provider 群)
  ├─ metrics/* (複雑性・スメル集計・未配線の認知負荷)
  ├─ dictionary/* / markdown/* / text/* / citation / reference
  └─ communication/* / thinking/* (実験機能、診断パイプライン外)
```

### 1.2 サブシステム別

| サブシステム | 主な実装パス | 状態 | 確認済みの事実・制約 |
|---|---|---|---|
| Core 型・設定 | `src/core/types.ts`, `src/core/config/{schema,validate,presets,transfer}.ts` | ✅ | `AppConfig` schema v2。`analysis` に6 Pack と形態素設定を保持。全79登録Ruleが General プリセットに含まれる。 |
| ルールエンジン | `src/core/engine/engine.ts`, `src/core/text/{mask,positions,segmenter}.ts` | ✅ | Fast/Deep/Idle の3層。`prepareOwnRuleExecution` でマスク・行索引・レジストリを request 内共有。`normalizeDiagnostics` が UTF-16 サロゲート境界と範囲を検証。個別ルール例外は `ruleErrors` に隔離。 |
| RuleProvider / Registry | `src/core/rules/registry.ts`, `src/core/rules/providers/{builtin,textlint,types}.ts` | ✅ | `builtin` 76 Rule + `textlint` 3 Rule（Manifest のみ、実行は Adapter）。ID 重複・manifest/runtime 不一致を起動時検証。 |
| textlint Adapter | `src/core/engine/textlint-adapter.ts`, `src/core/engine/textlint-span.ts` | ✅ | Deep Tier で動的 import。`sentence-length` / `nfd` / `hankaku-kana` の3つのみ。UTF-16 修正範囲検証、重複ID回避、fix は Suggestion 扱い。 |
| Analysis Packs / Resolver | `src/core/analysis/{contracts,resolver,packs,profile-settings,legacy-runtime-gate}.ts` | 🟡 | 6 Pack（core/grammar/dictionary/morphology/technical/style）、依存・循環・capability を検証する resolver は実装済み。しかし実行時ゲートは `legacy-runtime-gate.ts` 経由で **dictionary Pack の3 Rule のみ**。他 Pack は metadata-only。 |
| Analysis Worker | `src/worker/analysis.worker.ts`, `src/state/lint-controller.ts`, `src/worker/{protocol,revision-gate}.ts`, `src/state/tier-completion.ts` | ✅ | Fast 100ms / Deep 250ms / Idle `requestIdleCallback`。10秒 watchdog、最大3回再起動、revision ゲート、shadow lint 用負 revision。 |
| NLP 契約・位置検証 | `src/core/nlp/{types,prose-regions,offset-map,morph-token-validator,token-validator,ipadic-zip-inspector,ipadic-zip-extractor,archive-installer}.ts` | ✅ | AP-09/AP-10 の不変条件を実装。ProseRegion は元文の連続 UTF-16 スライス、UTF-8 byte→UTF-16 変換、トークン列の全件検証、部分成功なし。 |
| NLP Worker / 辞書 | `src/worker/nlp.worker.ts`, `src/core/nlp/{worker-client,worker-protocol,session-coordinator,lindera-adapter}.ts`, `src/components/SettingsDialog.tsx` | 🟡❓ | 独立 Worker、セッション/epoch/タイムアウト/キャンセルは実装。実辞書はアプリ非同梱で、設定画面から同意後に `lindera-ipadic-7.4.2.zip` を選択して OPFS へ導入する方式。実辞書を使った E2E 精度・性能・ブラウザ互換は未検証。 |
| NLP Controller / Provider | `src/state/nlp-controller.ts`, `src/core/nlp/{simple-ppdb,enumeration,particle-repetition,noun-chain}-provider.ts` | 🟡 | 1500ms デバウンス、`ipadicLicenseAccepted` ゲート、revision ガード、Simple PPDB 遅延ロードは実装。しかし4つの NLP ルールは Registry/Analysis Catalog/Resolver を通らず、`nlpSuggestions` フラグで直接有効化され、`appState.nlpDiagnostics` へ直接合流する。 |
| 品詞ハイライト | `src/editor/pos-highlight.ts`, `src/styles/pos-highlight.css` | ✅ | `MorphToken.pos` を9分類の Decoration に変換。ドキュメント変更でクリア。 |
| 複雑性スコア / Gutter | `src/core/metrics/sentence-complexity.ts`, `src/editor/complexity-gutter.ts` | ✅ | 文長・読点・述語推定・条件節・括弧の重み付きスコア（0–10、4段階）。正規表現による暫定述語推定で、形態素解析は未使用。Gutter は300msデバウンス、行単位で最高スコアを表示。 |
| MetricsDashboard | `src/components/MetricsDashboard.tsx`, `src/core/metrics/prose-smells.ts` | ✅ | 基本統計、複雑度バー・因子平均・複雑な文、冗長度、スメル内訳、暫定リーダビリティ。複雑性を独自に500msデバウンスで再計算。 |
| 認知負荷分析 | `src/core/metrics/cognitive-load.ts`（基準コミット外・未追跡） | 🟡 | 8次元（語彙/文法/構文/記憶参照/情報密度/論理/文脈/視覚）のヒューリスティック実装が存在。監査開始時は未配線・テストなしだったが、監査中に並行変更で Dashboard/DiagnosticsPanel への配線とテスト追加が作業ツリーに出現（未コミット・検証未実施）。 |
| Diagnostics UI | `src/components/DiagnosticsPanel.tsx`, `src/state/app-state.ts`, `src/state/ignored-diagnostics.ts` | ✅ | 深刻度・スメル絞り込み、Smell バッジ、複数候補ピッカー、インライン差分、Safe Fix 一括適用、文書単位の無視/再表示、ルールエラー表示。 |
| Formatter / Safe Fix | `src/core/formatter/{formatter,lint-safety}.ts`, `src/core/diagnostic-fixes.ts`, `src/state/actions.ts` | ✅ | Safe Fix のみ自動適用。重複範囲は先勝ち。Format 前後で全3 Tier の完全性・revision・ruleError を検査し、Shadow で新規 Error が増える場合や不完全な場合は中止。Quick Fix は現在の診断集合に存在することも検証。 |
| ストレージ | `src/storage/{bootstrap,runtime,storage}.ts`, `src/storage/db/*`, `src/storage/repositories/*`, `src/workspace/workspace-service.ts`, `src/document/*` | ✅ | IndexedDB v2（workspaces/profiles/documents/snapshots/suppressions 等）とメモリ fallback。Private Session / Local Library、文書履歴、本文検索、移行、原子性、プライバシー境界のテスト群あり。 |
| 辞書 | `src/core/dictionary/{curated-typos,joyo-kanji,manifest,pack-codec,static-pack-loader}.ts` | 🟡 | 13件の内蔵誤字辞書、常用漢字判定、静的辞書パック loader/codec は実装。マニフェストは `reviewStatus: pending`。ユーザー辞書の実行時統合は未実装。 |
| 質問分析 / ブレスト | `src/core/communication/*`, `src/core/thinking/*`, `src/components/{CommunicationReviewDialog,BrainstormDialog}.tsx` | ✅（実験） | 読み取り専用・明示操作・Lint/自動修正から独立。ブレストはタブ内メモリのみ。 |
| テスト / ベンチマーク | `tests/**`（197 test files）, `e2e/schneewrite-poc.spec.ts`（18 tests）, `scripts/benchmark-analysis.ts`, `src/dev/worker-benchmark.ts`, `dev/benchmark.html`, `tests/performance/*`, `tests/corpus/*` | 🟡 | ルール・storage・worker・位置検証のテストは厚い。Benchmark は合成テキストの CPU/Worker RTT のみ。コーパスは合成データで、実文書精度の測定実績はない。NLP 実辞書の性能・精度 Benchmark は未整備。 |

---

## 2. 既存ルールインベントリ

凡例: `F`=fast, `D`=deep, `I`=idle、`[T]`=textlint Adapter 実行、`[NLP]`=Registry/Manifest 未登録の NLP 実行時ルール。
登録済みは **79 Rule**（builtin 76 + textlint 3）。加えて未登録 NLP ルール ID が **4** ある（実行時合計 80 ID）。

### evidence（3 Rule）
- D: `evidence/citation-number`, `evidence/citation-comparison`, `evidence/citation-external-fact`

### markdown（11 Rule）
- F: `markdown/blockquote-blank-lines`, `markdown/blockquote-spacing`, `markdown/duplicate-heading`, `markdown/empty-heading`, `markdown/empty-link-text`, `markdown/empty-table-cell`, `markdown/ordered-list-numbering`, `markdown/table-columns`, `markdown/unchecked-task-item`, `markdown/unclosed-code-fence`
- D: `markdown/heading-order`

### reference（7 Rule）
- D: `reference/undefined`, `reference/empty-url`, `reference/malformed-url`, `reference/broken-anchor`, `reference/duplicate-id`
- I: `reference/unused`, `reference/duplicate-anchor`

### style（29 登録 + 2 NLP 未登録）
- F: `style/additive-conjunction-density`, `style/ambiguous-subject`, `style/business-document-structure`, `style/clause-comma`, `style/consecutive-conjunction`, `style/date-weekday-mismatch`, `style/duplicate-sentence`, `style/excessive-abbreviation`, `style/honorific-consistency`, `style/list-count-mismatch`, `style/max-kanji-continuous-length`, `style/meeting-minutes-sections`, `style/missing-terminal-period`, `style/mixed-conjunction-density`, `style/nested-clause`, `style/non-joyo-kanji`, `style/particle-no-chain`, `style/repeated-sentence-ending`, `style/reversed-date-range`, `style/reversed-number-range`, `style/sentence-split`, `style/unclear-requirement`, `style/unresolved-reference`, `style/weak-specification`
- D: `style/comma-count`, `style/sentence-length` [T]
- I: `style/cross-paragraph-tone`, `style/mixed-tone`, `style/paragraph-density`
- NLP 未登録: `style/enumeration-list`, `style/noun-chain-morph`

### typography（13 Rule）
- F: `typography/alnum-width`, `typography/brackets`, `typography/date-format-consistency`, `typography/full-width-space`, `typography/invisible-separator`, `typography/punctuation`, `typography/repeated-punctuation`, `typography/unit-notation-consistency`, `typography/unnecessary-space`, `typography/version-notation-consistency`
- D: `typography/hankaku-kana` [T], `typography/nfd` [T]
- I: `typography/katakana-long-vowel`

### wording（16 登録 + 2 NLP 未登録）
- F: `wording/ambiguity`, `wording/common-typo`, `wording/double-honorific`, `wording/double-negative`, `wording/doubled-object-particle`, `wording/honorific-request`, `wording/kudasai-hiragana`, `wording/ng-word`, `wording/nominalized-action`, `wording/ra-nuki`, `wording/redundancy`, `wording/repeated-phrase`, `wording/request-cushion-review`, `wording/sa-ire`, `wording/tautology`, `wording/terminology`
- NLP 未登録: `wording/simple-ppdb`, `wording/particle-repetition-morph`

### 修正種別・スメル分類の要点
- `fixKind: 'safe'` を返し得るのは typography 系（`alnum-width`, `full-width-space`, `unnecessary-space`, `punctuation`, `repeated-punctuation`）、wording 系（`redundancy` の一部, `terminology`, `kudasai-hiragana`）、およびユーザー設定の `ng-word`（replacement 指定時）。
- NLP 由来の4ルールは `suggestion` または `none` のみで、Safe Fix にはならない。
- Prose Smell は17種が `src/core/rules/smell-mapping.ts` に定義。ただし次節の ID 不整合がある。

---

## 3. ギャップ・技術的負債・重複

### 3.1 重大な統合ギャップ

1. **NLP ルールが Registry / Analysis Catalog / Resolver の外にある**
   - `wording/simple-ppdb`, `style/enumeration-list`, `wording/particle-repetition-morph`, `style/noun-chain-morph` は `listRuleManifests()` に存在せず、Settings のルール一覧・プリセット・`config.rules`・Pack 解決の対象外。
   - `nlp-controller.ts` は `config.nlpSuggestions` を直接読み、`ipadicLicenseAccepted` のみをゲートに `appState.setNlpDiagnostics` へ直接投入する。`analysis.packs`（morphology/style）・provider readiness・asset readiness・`resolveAnalysisRules()` を経由しない。
   - `style/enumeration-list` 等は `morphology` Pack ではなく `nlpSuggestions` で制御され、設計書の「Pack はルール所有、morphology は capability 供給」という責務分離と不整合。
2. **Pack 実行時ゲートが dictionary の3ルールに限定**
   - `src/core/analysis/packs.ts` は3つの辞書ルール以外をすべて `core` に割り当てる互換 Catalog。`grammar` / `morphology` / `technical` / `style` の ON/OFF は現状診断に影響しない。
   - ロードマップの「Analysis Packs v5 と統合済み」という表現は、現状では **metadata/contract 統合まで**であり、実行時統合は未完了。
3. **Smell マッピングの ID 不整合**
   - `smell-mapping.ts` は `style/repeated-phrase` を登録しているが、実在する ID は `wording/repeated-phrase`。そのため反復表現が `duplicated-statement` バッジ/集計に載らない。
   - 未追跡の `cognitive-load.ts` は `style/duplicated-sentence` を参照しているが、実在 ID は `style/duplicate-sentence`（さらに同ファイルの `RULE_WEIGHTS` は未登録 NLP ID も参照）。
4. **NLP 診断の来歴・状態表示が粗い**
   - `nlp-controller.ts` の `toNlpDiagnostic()` は `source: 'core'` 固定で、NLP 由来であること・provider・辞書バージョン・evidence・confidence class を持たない。設計書 v5 §13 の `NlpFinding` / provenance と乖離。
   - 診断パネルは既存ルールエラーや NLP の実行状態（待機/解析中/失敗/対象外）を診断リスト上で区別しない。Header の NLP 状態チップと Settings には状態表示がある。
   - Worker 失敗時は `nlpStatus='error'` になるが、診断0件と「解析不能」は Diagnostics 上で区別されにくい。

### 3.2 重複・計算資源の無駄

- **複雑性スコアの二重計算**: `EditorPane` → `updateComplexity()`（300ms）と `MetricsDashboard` の `scoreSentenceComplexity()`（500ms）が同じ文書を別々に同期計算する。Gutter と Dashboard で更新時刻がずれ、長文ではメインスレッド負荷が二重になる。
- **トークンは既に1回だけ生成されているが、下流の分析基盤がない**: `nlp.worker` は `ProseRegion[]` と `MorphToken[]` を1回返し、`appState.morphTokens` に保持している。POS ハイライトは消費するが、複雑性・認知負荷・構文/語彙/談話系の分析はトークンを再利用していない。逆に複雑性は正規表現で述語を再推定している。
- **似た診断の重複候補**: `style/sentence-length`（textlint）と `style/sentence-split`、`style/duplicate-sentence` と `wording/repeated-phrase`、`style/max-kanji-continuous-length` と `style/noun-chain-morph`、`wording/redundancy` と `wording/simple-ppdb` は同一箇所で重なり得る。Aggregator の `equivalenceMap` / issueFamily による明示的な重複抑制は未実装。
- **ID 生成規約の不一致**: Engine の `normalizeDiagnostics()` は `ruleId@start-end`（重複時 `#n`）、NLP provider は `ruleId@start-end-index` を独自生成している。`AlternativePicker` 等の既存 UI は動くが、Aggregator 統一時に揃える必要がある。

### 3.3 文書・実装の乖離 / 未検証事項

- **ロードマップの記述**: `docs/vision/schneewrite-roadmap.md` は「Phase 1 P0 の IPADIC ライセンス承認フロー完了」等としつつ、既知の制約に「`licenseReview: 'pending'` のため Worker が provider-unavailable」と旧記述が残る。実装は `IPADIC_ARCHIVE_SPEC.licenseReview = 'approved'` + 設定画面の同意チェック + 手動ZIPインストール。README には「IPADIC は本番サイトへ配布・ロードしていない」「ライセンス未承認」とあり、実装・仕様書間で記述が揺れている。
- **Safe Fix の範囲**: ロードマップ設計原則は「Safe Fix は typography 限定」だが、実装では `wording/terminology`・`wording/redundancy` の一部・`wording/kudasai-hiragana`・ユーザー `ng-word` も Safe Fix。意図的な拡張なら文書側の更新が必要。
- **`scoreSentenceComplexity` のサロゲート問題（コード読解上の懸念）**: `maskStructuralLines()` が `[...text]`（コードポイント配列）を作り、UTF-16 インデックスで構造行を空白埋めして `join()` している。絵文字などサロゲートペアを含む文書で Markdown 構造行があると、マスク長・オフセットがずれる可能性が高い。再現テスト未確認。
- **`cognitive-load.ts` の未配線 / 並行変更**: 基準コミットには含まれず、監査開始時は参照なし・`RULE_WEIGHTS` に ID 不整合（`style/duplicated-sentence`）があった。監査中に他エージェントが配線・テスト追加を進めているため、統合時には ID 修正と基準コミットへの取り込み可否の判断が必要。
- **実世界品質・性能**: `tests/corpus/*` は合成コーパスで、設計書自身が「合成コーパス ≠ 実世界精度」と明記。実文書 holdout の precision/recall、NLP 実辞書での精度、ブラウザ実機の入力遅延・メモリは未計測。
- **辞書ライセンス**: 内蔵誤字辞書の manifest は `licenseId: 'NOASSERTION', reviewStatus: 'pending'`。IPADIC はコード上 `approved` だが README は再配布ライセンス未承認と説明しており、配布判断を明確化する必要がある。
- **テストの実カバレッジ**: E2E の NLP テストは「Worker が落ちない」「未導入時は provider-unavailable で正常」程度で、実辞書導入後のトークン生成・診断表示・POS ハイライト・Simple PPDB を検証していない。

---

## 4. 提案: Provider 責務分担と既存コードへの接続（トークナイザ再実行なし）

### 4.1 基本原則

- **トークン化は Morphological のみが所有**し、`nlp.worker` で文書ごとに1回だけ実行する。
- 下流 Provider はすべて **不変な `AnalysisSnapshot` を入力に取る純粋関数** とし、Worker 呼び出し・再トークン化を行わない。
- UI / Controller / Aggregator は `AnalysisSnapshot` と各 Provider の `Finding[]` を共有し、同じ文書 revision で再計算しない。

```text
Document revision + config generation + provider/dictionary hash
        │
        ▼
[Morphological] ──> AnalysisSnapshot { revision, text, regions[], tokens[], sentences[], snapshotId }
        │
        ├──> [Syntax]       (tokens のみ; 係り受け/文節。ローカルならヒューリスティック)
        ├──> [Lexical]      (tokens + 辞書/用語集/PPDB)
        ├──> [Semantic]     (optional; 語彙関係・同義語まで。未実装なら unavailable)
        ├──> [Discourse]    (regions/sentences/tokens; 文書全体)
        ├──> [CognitiveLoad](snapshot + diagnostics; 診断ではなく指標)
        └──> [RewriteCandidateGenerator] (snapshot + findings/resources)
                    │
                    ▼
             [RewriteEvaluator] (候補の適用シミュレーション・安全性/差分)
                    │
                    ▼
[DiagnosticAggregator] (Resolver eligibility + 検証 + 重複排除 + provenance + 並び順)
          │                         │
          ▼                         ▼
[Visualization]                 [Benchmark]
```

### 4.2 各 Provider の責務と配置案

| Provider | 責務 | 既存コード接続先 / 変更方針 |
|---|---|---|
| **Morphological** | 文書を ProseRegion に分割し、Lindera で1回だけトークン化、検証済み `MorphToken[]` と文境界を提供 | 既存 `extractProseRegions`, `Utf8OffsetMap`, `validateMorphTokenSequence`, `worker-protocol`, `nlp.worker` をそのまま中核に。`nlp.worker` の返却を `NlpRegionTokens[]` から、または main thread で `AnalysisSnapshot` を組み立てる形に拡張。`NlpSessionCoordinator` のスナップショット identity をキャッシュキーに流用。 |
| **Syntax** | 文節・係り受け・主語/述語/目的語の関係（可能な範囲）を推定 | 現状未実装。まず `MorphToken` の `pos`/`posDetails`/助詞から文節境界・述語・主語候補のローカル解析を `src/core/analysis/syntax/` に追加し、`ambiguous-subject` / `unresolved-reference` / `nested-clause` の高度化に利用。GiNZA/KWJA は将来の optional provider とし、デフォルト経路にしない。 |
| **Lexical** | 語彙・表記・言い換えの候補生成に使う辞書参照（PPDB、誤字、用語集、用户辞書、同義語） | 既存 `simple-ppdb-provider.ts`, `curated-typos.ts`, `terminology.ts`, `dictionary/*` を分離。`simple-ppdb-provider` の辞書ロードとマッチングを「リソース参照」と「候補生成」に分割し、`MorphToken` の lemma/surface を再利用。Sudachi 同義語辞書等は将来の辞書データ追加として扱う。 |
| **Semantic** | 文・語の意味的近さ、含意、事実関係の補助 | ⬜ 未実装。ブラウザ完結・LLM 不使用の原則では、まず同義語/語彙関係の範囲に限定。意味的正しさを保証しない。提供できない場合は `provider-not-ready` として明示的にスキップし、0件と偽装しない。 |
| **Discourse** | 段落・文間の結束、指示語、話題一貫性、構成の分析 | 既存 Idle/Deep ルール（`paragraph-density`, `cross-paragraph-tone`, `mixed-tone`, `unresolved-reference`, `duplicate-sentence`, `consecutive-conjunction` 等）を文書スナップショット上の解析として整理。`ProseRegion` と `sentenceId` を利用し、再トークン化しない。 |
| **Cognitive Load** | 文書の認知負荷を多次元で推定し、可視化・改善候補の優先度付けに使う | `sentence-complexity.ts` と未追跡 `cognitive-load.ts` を統合。述語数・節数・品詞分布・長いカタカナ語等を `MorphToken` から取得可能にし、正規表現フォールバックはトークン欠落時のみ。診断（`Diagnostic`）ではなく `AnalysisMetric` として出力し、Gutter/Dashboard の入力に一本化。 |
| **RewriteCandidateGenerator** | スパンと候補列（replacement/alternatives）を生成。元文・文脈の保証はしない | 既存 `sentence-split`, `enumeration-provider`, `simple-ppdb-provider`, `redundancy` suggestion 等を共通 `RewriteCandidate` 型に統一。NLP 系は `fixKind: 'suggestion' | 'none'` 固定。候補生成は `AnalysisSnapshot` と finding を使い、独自 ID は Aggregator に委譲。 |
| **RewriteEvaluator** | 候補を適用した場合の差分・意味保持リスク・スコア変化を評価し、候補の妥当性を説明 | 既存 `diagnostic-fixes.ts`, `formatter/lint-safety.ts`, `DiagnosticsPanel` の `DiffPreview` を基礎に、候補適用後の複雑性/認知負荷差分、品詞・内容語保持、既存ルール Shadow 再評価を追加。**自動適用はしない**。Formatter の Safe Fix 経路とは分離し、評価失敗は候補を出さない。 |
| **DiagnosticAggregator** | 全 Provider/Rule の Finding を検証・正規化・重複排除・並び替えし、Resolver の eligibility を適用 | 既存 `engine.normalizeDiagnostics`, `sortDiagnostics`, `analysis/resolver.ts`, `app-state` の `allDiagnostics` を統合。NLP Finding も Manifest 登録し、`resolveAnalysisRules` の結果と突き合わせ。`equivalenceMap` / `issueFamily` で重複を抑え、`source` / `providerId` / `evidence` を保持。`nlpDiagnostics` 直接合流は廃止。 |
| **Visualization** | 診断・スメル・複雑性・認知負荷・POS を同一スナップショットから描画 | `EditorPane` の複雑性 Gutter と `MetricsDashboard`、`pos-highlight.ts`、`DiagnosticsPanel` を、共有 derived signal / selector に接続。複雑性の二重計算とデバウンス差を解消。Gutter は行単位集約を維持しつつ、文単位スパンを参照可能にする。 |
| **Benchmark** | 品質（Precision/Recall/FPR）、性能（tokenize 1回あたり・Provider 別・UI 遅延・メモリ）を分離計測 | 既存 `scripts/benchmark-analysis.ts`（合成 own-rule CPU）、`src/dev/worker-benchmark.ts` + `dev/benchmark.html`（Worker RTT）、`tests/corpus/scorer.ts` を拡張。`AnalysisSnapshot` のキャッシュヒット率と Provider 別時間、実辞書 E2E、実文書 holdout を別レポートに。 |

### 4.3 再トークン化を避ける具体策

1. **スナップショットの単一所有**: `nlp.worker` の結果を main thread で `AnalysisSnapshot` に固定化し、`revision`・`docType`・`providerId`・`dictionarySha256`・`contentNonce`・config generation をキーに in-memory cache を持つ（`NlpSessionCoordinator` の identity を拡張）。Private Session では永続化しない。
2. **下流 Provider の純粋化**: Syntax/Lexical/Discourse/CognitiveLoad/RewriteCandidateGenerator は `snapshot: AnalysisSnapshot` を引数に取り、`Worker` や `fetch` を呼ばない。辞書リソースは `Lexical` が注入済みの読み取り専用リソースとして受け取る。
3. **既存 `MorphToken` の活用**: `sentenceId` / `regionId` / `pos` / `posDetails` / `lemma` / `conjugationType` / 位置情報をそのまま利用。複雑性の述語推定・節推定はトークンがある場合は形態素ベース、ない場合のみ既存正規表現にフォールバックする。
4. **Aggregator で1回だけ正規化**: `normalizeDiagnostics` 相当の位置・ID・サロゲート検証を NLP Finding にも適用し、Provider 独自 ID を廃止。`applyFixes`/QuickFix は既存の現在診断チェックを維持する。
5. **段階移行**: いきなり Worker 間通信を増やさず、まず `appState.morphTokens` を `AnalysisSnapshot` に包み、既存4 Provider を pure 関数として再利用する。次に Resolver/Manifest へ登録し、最後に他 Provider を追加する。

---

## 5. 優先ロードマップ（P0–P4）と既存コード対応

### P0 — 足場の整合と回帰防止（最優先・小規模）
- **ID/分類の不整合修正**: `smell-mapping.ts` の `style/repeated-phrase` → `wording/repeated-phrase`、`cognitive-load.ts` の `style/duplicated-sentence` → `style/duplicate-sentence`（統合する場合）。回帰テスト追加。
- **複雑性のサロゲート安全性確認**: `maskStructuralLines()` のコードポイント配列と UTF-16 インデックス混在を再現テストで確認し、UTF-16 単位でマスクするよう修正候補。
- **複雑性計算の一本化**: `EditorPane` と `MetricsDashboard` の二重計算を共有 signal/関数に寄せ、デバウンスと入力の一貫性を確保（将来的には Worker/derived 化）。
- **ドキュメント整合**: ロードマップと README の IPADIC ライセンス/配布状態、Safe Fix 範囲、Pack 実装状況を現実に合わせる。
- **監査上の注意**: 未追跡 `cognitive-load.ts` は P1 統合まで追跡・テスト対象から外すか、正式に取り込む判断を記録する。

### P1 — NLP ルールの Manifest/Resolver 統合とスナップショット化
- 4つの NLP ルールを `RuleManifest` / `createLegacyAnalysisCatalog()` / `ANALYSIS_PROVIDER_IDS` の整合に載せる（`lindera-ipadic` の capability と `morphology`/`style` Pack 所有を定義）。
- `nlp-controller.ts` の直接 `nlpSuggestions` 制御を `resolveAnalysisRules()` ベースへ移行。`consent-required` / `provider-not-ready` / `asset-not-ready` / `pack-disabled` を構造化して扱う。
- `AnalysisSnapshot`（tokens/regions/sentences/revision/config generation）を導入し、POS ハイライト・NLP Provider・複雑性/認知負荷が同じトークンを読むようにする。
- NLP Finding に `providerId`・`evidence`・`confidenceClass` を追加し、`Diagnostic` 表示で来歴を出せるようにする（既存 `Diagnostic` の後方互換に注意）。
- `toNlpDiagnostic` の独自 ID を Engine/Aggregator の正規化に統一。

### P2 — 純粋 Provider 層と Rewrite パイプライン構築
- `src/core/analysis/` 配下に Provider 契約（`AnalysisSnapshot`, `Finding`, `RewriteCandidate`, `AnalysisMetric`）と純粋実装を追加。
- Lexical: Simple PPDB を辞書リソースと候補生成に分離。用語集・誤字辞書・ユーザー辞書の参照 API を統一。
- RewriteCandidateGenerator / RewriteEvaluator を導入し、既存 Suggestion（sentence-split, enumeration, PPDB, redundancy suggestion）の差分プレビューと評価を統一。Safe Fix の Formatter 経路は変更しない。
- Cognitive Load: `cognitive-load.ts` を `AnalysisSnapshot` + 診断結果から計算する `AnalysisMetric` に統合し、Dashboard に8次元表示（ID 修正・テスト付き）。Gutter と Dashboard は同じ複雑性結果を共有。
- DiagnosticAggregator: `allDiagnostics` を一本化し、`equivalenceMap` / `issueFamily` で重複候補を抑制。`source` と provenance を保持して並び順を決定論的に固定。
- Visualization: 複雑性 Gutter・Dashboard・POS ハイライト・Diagnostics を snapshot revision で同期し、古い表示を出さない。

### P3 — 高度解析（optional・ブラウザ原則を維持）
- Syntax: 形態素トークンから文節・主語/述語候補を推定し、`ambiguous-subject` / `unresolved-reference` の精度向上へ段階適用。GiNZA/KWJA は明示 opt-in の別 Provider とし、既定バンドル・既定通信には載せない。
- Discourse: 文書全体の文脈・参照・結束分析を Idle Tier 相当の派生解析として追加（既存ルールの置換ではなく精度補助）。
- Semantic: 同義語・語彙関係など検証可能な範囲から開始。LLM/外部 API は導入しない。利用不可状態を明示。
- Benchmark: 実辞書を使った NLP Provider 群の精度・FPS・レイテンシ計測、スナップショットキャッシュのヒット率、ブラウザ別メモリを `dev/` と `scripts/` に追加。実文書 holdout コーパスを別管理する。

### P4 — 品質保証とプロダクト化
- 実 IPADIC を用いた E2E 受入（複数ブラウザ、OPFS 永続化/削除、ライセンス同意、Private Session での非永続化、失敗時の fail-closed）。
- Pack/Provider 切替とスナップショットキャッシュ無効化の回帰テスト、Privacy 境界の監査、辞書ライセンス/NOTICE の確定。
- 性能予算（Fast/Deep/Idle、NLP デバウンス、Dashboard/Gutter 更新）と、ルール追加時の必須テスト（位置・サロゲート・否定例・重複）を文書化。
- 既存の `communication` / `thinking` 実験機能は診断パイプラインと分離したまま、必要なら別イニシアチブで評価する。

---

## まとめ（6 bullets）

- **コア基盤は堅実**: 79登録ルール（builtin 76 + textlint 3）と3層 Worker、UTF-16 位置検証、Formatter の Baseline/Shadow fail-closed、IndexedDB/Private Session は実装・テストとも充実している。
- **NLP は「動く部品」はあるが統合が未完了**: 4つの NLP ルールは Registry/Catalog/Resolver を通らず `nlpSuggestions` で直接投入され、Pack・Provider readiness・provenance の管理外にある。
- **Analysis Packs はメタデータ層まで**: resolver と Profile 設定はあるが、実行時ゲートは dictionary Pack の3ルールのみで、grammar/morphology/technical/style の切替は現状診断に効かない。
- **具体的な不整合**: `smell-mapping.ts` の `style/repeated-phrase`（正: `wording/repeated-phrase`）、未追跡 `cognitive-load.ts` の `style/duplicated-sentence`（正: `style/duplicate-sentence`）、複雑性スコアの二重計算とサロゲート処理の要検証箇所がある。
- **次の一手（P0–P1）**: ID/回帰修正と複雑性計算の共有化、NLP ルールの Manifest/Resolver 登録、`AnalysisSnapshot` による単一トークン化と POS/複雑性/Provider の共有が最小コストで最大の整合性改善になる。
- **その先（P2–P4）**: 純粋 Provider 層（Morphological が唯一のトークナイザ、下流は snapshot 消費）、RewriteCandidateGenerator/Evaluator、DiagnosticAggregator、CognitiveLoad の可視化統合、実辞書 E2E と実文書 Benchmark の順に積む。実世界精度とブラウザ性能は現時点で未検証であり、合成コーパスの成功を精度保証とみなさない。
