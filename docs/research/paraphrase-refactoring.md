# 言い換え・リファクタリング機能の調査と設計

- 調査日: 2026-12-26
- 対象リポジトリ: `/Users/lamy210/dev/github/japanese_text`（HEAD `026dea1`）
- 目的: 既存のパラフレーズ候補・文体診断・Formatter を踏まえ、日本語文章のリファクタリング機能（操作一覧、生成方式、候補評価、ランキング/UI、実装バックログ）を整理する。
- 前提方針: **ブラウザ完結・本文非送信・LLM 不使用を既定**とし、意味を変え得る変更は `fixKind: 'suggestion'` に限定して自動適用しない。既存 Formatter は `safe` のみを適用する契約を維持する。

---

## 0. 現行実装の確認（調査時点）

| 層 | 現状 | 根拠ファイル |
| --- | --- | --- |
| 診断データ | `Diagnostic` は `fixKind: 'none' \| 'safe' \| 'suggestion'`、`replacement`（第一候補）と `alternatives`（追加候補）を持つ。`alternatives` は最大 10 件・各 200 文字に制限 | `src/core/types.ts`, `src/core/config/schema.ts`, `src/core/config/validate.ts` |
| 候補列挙 | `fixCandidates()` が `replacement` → `alternatives` の順で重複なく列挙。Quick Fix は候補 index を `replacement` / `alternatives[index-1]` に対応させる | `src/core/diagnostic-fixes.ts`, `src/state/actions.ts` |
| 自動修正 | `formatDocument` は `fixKind === 'safe'` かつ `replacement` ありのみ適用。`suggestion` は Format Document の対象外 | `src/core/formatter/formatter.ts`, `src/core/formatter/lint-safety.ts` |
| 言い換え（NLP） | Simple PPDB を遅延ロード（約 575KB、`simple-ppdb.json` v2、10,000 source）。Lindera 形態素解析の名詞（固有名詞除外）・動詞/形容詞（lemma）と照合し、`prob` 降順の先頭を `replacement`、残りを `alternatives` にする。常に `suggestion` | `src/core/nlp/simple-ppdb-provider.ts`, `src/assets/simple-ppdb.json` |
| 列挙→箇条書き | 名詞句 3 項目以上の列挙 + 限定助詞 + 短い述語 + 句点終端の安全形だけを `以下…` + `- 項目` に変換する `suggestion` | `src/core/nlp/enumeration-provider.ts` |
| その他 NLP 診断 | 名詞連鎖（`style/noun-chain-morph`, `fixKind: 'none'`）、助詞重複（`wording/particle-repetition-morph`, `fixKind: 'none'`） | `src/core/nlp/noun-chain-provider.ts`, `src/core/nlp/particle-repetition-provider.ts` |
| Fast ルール | 冗長表現（一部 safe / 一部 suggestion / 一部 none）、文分割候補（suggestion、最大 3 候補）、重複文削除（suggestion）、名詞化動詞・二重否定・同語反復・曖昧語・主語曖昧・弱い仕様表現・不明確要求・指示語参照切れ・過剰略語・文書構成チェック等は診断のみ中心 | `src/core/rules/fast/redundancy.ts`, `sentence-split.ts`, `duplicate-sentence.ts`, `nominalized-action.ts`, `double-negative.ts`, `tautology.ts`, `ambiguity.ts`, `ambiguous-subject.ts`, `weak-specification.ts`, `unclear-requirement.ts`, `unresolved-reference.ts`, `excessive-abbreviation.ts`, `business-document-structure.ts` |
| NLP 統合 | `nlp-controller.ts` が IPADIC ライセンス同意後に 1500ms デバウンスで Worker を呼び、`nlpSuggestions` の個別フラグ（paraphrase / bulletize / particleRepeat / nounChain）で Provider を出し分け。文書 revision が変わったら破棄 | `src/state/nlp-controller.ts` |
| Smell 体系 | `paraphrase-candidate`, `list-candidate`, `noun-chain` など 17 Smell を実装済みとしてマッピング | `src/core/rules/smell-mapping.ts` |
| UI | DiagnosticsPanel の `AlternativePicker` が複数候補の `<select>`、適用ボタン、`DiffPreview`（変更前後のインライン差分）を表示 | `src/components/DiagnosticsPanel.tsx` |

> 補足: 既存の Simple PPDB 経路は「単語 1 トークンの置換」に限定され、文構造・否定・条件・数値の保護判定は持たない。複数候補ピッカーと差分表示は既にあるため、今後の拡張は「候補生成器の追加」と「候補評価器の共通化」に集中できる。

---

## 1. 操作カタログ

状態の定義:
- **実装済み**: 候補提示または診断が動作しており、テストで担保されている。
- **一部実装**: 限定パターンのみ、または置換候補なしの診断のみ。
- **未実装**: 専用の生成器・診断がない。

| # | 操作 | 状態 | 現行の実装・関連 | 不足している点 / 意味リスク |
| --- | --- | --- | --- | --- |
| 1 | 語彙平易化 | 一部実装 | `simple-ppdb-provider.ts`（`wording/simple-ppdb`）。名詞・動詞・形容詞の単語置換、固有名詞除外、候補複数 | 文脈を見ずに 1 語だけ置換する。難語→平易語の向きが保証されず、同音異義・専門用語・否定内の語も対象になり得る。評価器による保護が必要 |
| 2 | 類義語 | 一部実装 | Simple PPDB の `alternatives`。Sudachi 同義語辞書は未対応（ロードマップ記載） | 上位語・下位語・評価極性の違いを区別しない。品詞・活用の整合を保証しない |
| 3 | 冗長短縮 | 実装済み（限定） | `redundancy.ts`（safe: 表記ゆれ、suggestion: 「ということになります」等、「することができる」等は none）、`tautology.ts`（診断のみ）、`nominalized-action.ts`（診断のみ） | 辞書エントリが少数。目的語・助詞・活用に依存する短縮は none のまま。名詞化動詞の安全な置換候補は未生成 |
| 4 | 不自然修正 | 未実装 | 二重助詞 `particle-repetition-provider.ts` と助詞連鎖 `particle-no-chain.ts` は検出のみ | 文法性判定・活用誤り・助詞誤用の修正候補なし。ルールベースでは誤修正リスクが高い |
| 5 | 名詞→動詞 | 一部実装 | `nominalized-action.ts` が「確認を実施する」等を診断のみ（`fixKind` 未指定 = none）。例示のみで置換なし | 「情報の確認を実施する」→「情報を確認する」は助詞・語順の同時変更が必要。現在は意図的に置換しない設計 |
| 6 | 文分割 | 実装済み | `sentence-split.ts`（`style/sentence-split`）。長文の読点位置から最大 3 候補、`。` 置換の suggestion。連用中止・後続助詞・括弧内・見出し・引用は除外 | 分割位置の評価は文字列ヒューリスティック。分割後の文が長すぎる/短すぎる場合の指標評価は未接続 |
| 6 | 文結合 | 未実装 | なし。`duplicate-sentence.ts` は逆方向（重複削除） | 同一主語・連続短文の結合は助詞・接続表現の調整が必要で、意味リスクが高い |
| 7 | 条件分離 | 未実装 | `nested-clause.ts` は入れ子検出のみ、`sentence-split.ts` は条件節直後を分割禁止にしている | 「AかつBのときC」→「Aのとき、…」のような条件の独立文化は、条件の適用範囲（スコープ）を変える危険が高い。診断＋手動編集ガイドが現実的 |
| 8 | 主語・目的語の明確化 | 一部実装 | `ambiguous-subject.ts`（「〜が〜が好き」型の検出のみ、none）、`doubled-object-particle.ts`（重複助詞検出） | 主語省略文への主語補完は文脈・敬語・文体依存。候補生成より「誰が」を問う診断とチェックリスト向き |
| 9 | 指示語の具体化 | 一部実装 | `unresolved-reference.ts`（文書先頭/末尾の「上記」「以下」等の参照先欠落のみ、none） | 「それ」「これ」の先行詞解決は共参照解析が必要。候補置換は誤りの危険が大きい |
| 10 | 修飾語移動 | 未実装 | なし（`clause-comma.ts` 等は読点診断） | 係り受け解析なしでは移動先を決められない。「AとBを比較したC」の係り先曖昧を検出する診断が先 |
| 11 | 否定整理 | 一部実装 | `double-negative.ts`（6 パターン、none）、`redundancy.ts` の一部、`unclear-requirement` の「可能性」等 | 二重否定→肯定の置換は婉曲・強調の意図を消すため、現在は none。評価器で否定極性・確度を保持できる場合のみ候補化 |
| 12 | 語順変更 | 未実装 | なし | 日本語は語順変更の許容度が高いが、主題・焦点・情報構造を変える。安全な自動候補の対象外 |
| 13 | 箇条書き化 | 実装済み（限定） | `enumeration-provider.ts`（`style/enumeration-list`）。名詞句 3 個以上、限定助詞、述語まで 30 文字以内、句点終端 | 動詞句の列挙、番号付き列挙、既存リストの入れ子化は未対応。文中の列挙が `以下…` に置換される際の前後文整合は評価未実施 |
| 14 | 表形式 | 未実装 | Markdown の表診断（`table-columns.ts`, `empty-table-cell.ts`）はあるが、本文→表の変換候補はなし | 表の列設計は情報構造の判断。自動変換は誤りやすい。テンプレート挿入・提案レベル向き |
| 15 | 結論先出し | 一部実装 | `business-document-structure.ts` の「問い合わせ回答」プロファイルで、質問→回答の順なら「結論を先に」と info 診断 | 結論の内容判定はできない。文書全体の並べ替え候補は生成しない |
| 16 | 背景・理由・結論の分離 | 未実装 | `business-document-structure.ts` の見出し欠落チェック（相談メモ: 相談内容/前提・背景）が最も近い | 段落の役割分類（結論/理由/背景）は未実装。見出しテンプレート提案が現実的 |
| 17 | 重複統合 | 一部実装 | `duplicate-sentence.ts` は完全一致の重複文を削除 suggestion。`repeated-expression.ts` はフレーズ反復・接続詞過密を診断 | 類似文の統合（「〜です。〜です。」の統合）、重複段落の統合は未実装。削除 suggestion は前後文との接続語が残る場合がある |
| 18 | 段落再構成 | 未実装 | `paragraph-density.ts`（文数過多の検出）、`meeting-minutes.ts`（項目見出し検査）は近い | 段落の分割・結合・並べ替えは未実装。段落分割（長い段落→2段落）は文分割より安全な候補になり得る |
| 19 | 用語説明追加 | 一部実装 | `excessive-abbreviation.ts`（未定義略語の検出）、`terminology.ts`（用語統一） | 「初出時に正式名称を併記」候補の生成はなし。用語集（ユーザー設定）と組み合わせた挿入候補が可能 |
| 20 | 曖昧要求の具体化 | 一部実装 | `weak-specification.ts`（適切に・必要に応じて等）、`unclear-requirement.ts`（未定・TBD・検討中等）、`ambiguity.ts`（と思われます等）。すべて none | 具体化に必要な数値・期限・条件は本文外の情報。空欄テンプレート（「期限: [ ]」）の挿入候補として設計するのが安全 |

補足: 「不自然修正」「語順変更」「修飾語移動」「条件分離」は、ブラウザ内のローカル NLP で安全な置換候補を出すより、**検出＋確認観点の提示**に留める方が既存方針（意味を変える自動変更を禁止）と整合する。

---

## 2. 生成方式の比較

### 2.1 比較表（日本語・ブラウザ完結前提）

| 方式 | 仕組み | 長所 | 短所 | ブラウザ適用性 | 主な用途 |
| --- | --- | --- | --- | --- | --- |
| 辞書・ルール | 正規表現・固定句変換表（`redundancy.ts`, `tautology.ts`） | 決定的・高速・説明可能・テスト容易 | 文脈を見ない・網羅性が低い | ◎（既存） | 冗長短縮、表記ゆれ、定型句 |
| 言い換え辞書（PPDB/同義語辞書） | 語→語の候補表をトークンに照合（`simple-ppdb-provider.ts`） | 単語単位で候補複数・軽量 | 文脈無関係・固有名詞/専門語の保護が必要 | ○（既存、約 575KB 遅延ロード） | 語彙平易化、類義語 |
| 形態素解析 | Lindera WASM + IPADIC（既存） | 品詞・活用・lemma で精度向上。固有名詞除外が容易 | 係り受け・共参照は不明。辞書ライセンス同意が必要 | ○（既存、OPFS 辞書・ライセンスゲート） | 候補生成のフィルタ、保護スパン抽出、構造比較 |
| 構文解析（係り受け） | CaboCha / GiNZA / KWJA 等 | 主語・目的語・修飾関係の把握、条件スコープ | WASM 移植が重い／Python 前提が多くブラウザ単体では困難。モデルサイズ大 | △〜×（**未検証**。WASM ビルド・小型化の可否は Unknown） | 文分割位置・語順・条件分離の評価 |
| 埋め込み（embeddings） | 文ベクトル類似度 | 意味保持の近似評価、候補ランキング | 日本語モデルの配布サイズ・ライセンス・量子化精度は要検証 | △（小型 ONNX なら可能性。**未検証**） | 候補評価（意味類似度） |
| MLM（マスク言語モデル） | 文の一部マスク→代替語生成 | 文脈に合う語彙候補を生成可能 | モデルサイズ・推論コスト・誤生成・日本語モデルのライセンス確認が必要 | △〜×（WebGPU/WASM で小型モデルなら可能性。**未検証**） | 語彙候補の拡張（評価必須） |
| ローカル生成（小型 LLM） | WebGPU / llama.cpp WASM 等でローカル推論 | 文単位の書き換え・構造変更まで可能 | 数 GB のモデル配布、初回ロード、幻覚・意味改変リスク、端末差 | ×〜△（現実的でない／**未検証**） | 実験的機能に限定 |
| 任意の外部 LLM | ユーザー明示同意で API 送信 | 高品質な書き換え・説明 | 本文送信が既定方針と矛盾、オフライン不可、コスト、プライバシー | ×（既定方針外。オプトインの別機能として隔離する場合のみ） | 将来の任意機能（本設計の対象外） |

### 2.2 ブラウザ完結の制約

- **バンドル/配布サイズ**: 言い換え辞書は既に遅延 import（`simple-ppdb-provider.ts`）で起動時バンドルから除外している。新しいモデル・辞書は同じ方針（必要時ロード、失敗時は他診断を継続）を守る。
- **オフライン動作**: 既存は PWA/静的配信でオフライン利用を想定。外部モデル取得は初回のみ許容する場合も、失敗時に機能全体を止めない。
- **計算資源**: 解析 Worker（`src/worker/`）と NLP Worker（`NlpWorkerClient`）の二系統があり、重い推論を追加する場合は NLP Worker 側の 1500ms デバウンス・revision 不一致破棄（`nlp-controller.ts`）に乗せる。
- **ライセンス**: IPADIC は同意ゲートあり（`ipadicLicenseAccepted`）。Simple PPDB は `src/assets/simple-ppdb.json` に `"license": "CC BY-SA 3.0"` と帰属表示（Kajiwara & Komachi, 2017）が入っている。**CC BY-SA は share-alike のため、改変した辞書を配布する場合は同じライセンス条件と帰属表示に注意**（法的判断は要確認）。
- **UTF-16 オフセット**: 候補は必ず既存の UTF-16 `start`/`end` と整合させる。サロゲートペア・結合文字を含む置換では `offset-map.ts` と既存の境界テスト方針に従う。
- **プライバシー**: Private Session では本文・解析結果を保存しない。外部送信を伴う方式は既存の「LLM 不使用・本文非送信」方針の変更になるため、原則対象外。

### 2.3 OSS 候補とライセンス（確認状況）

| 候補 | 用途 | ライセンス（確認状況） | 備考 |
| --- | --- | --- | --- |
| Simple PPDB: Japanese（Kajiwara & Komachi, 2017） | 語彙平易化・類義語 | **CC BY-SA 3.0**（リポジトリ内 JSON のメタデータで確認済み） | 既に導入済み。`prob >= 0.3`, `maxSources: 10000`, `maxTargetsPerSource: 3` でフィルタ済み |
| Lindera / IPADIC | 形態素解析 | Lindera のライセンスは **未確認**。IPADIC はリポジトリの同意フロー対象（詳細条文は未確認） | 既に導入済み。利用者は設定で同意する |
| Sudachi / Sudachi 同義語辞書 | 類義語・正規化 | **未確認**（SudachiDict 本体と同義語辞書で条件が異なる可能性がある） | ロードマップに「未対応」と記載。導入前にライセンス・サイズ・表記を要確認 |
| Japanese WordNet | 類義語・上位下位 | **未確認** | 語彙数・カバレッジ・配布形式を要確認 |
| Juman / Juman++ | 形態素・構文 | **未確認** | ブラウザ WASM 対応は未確認 |
| GiNZA / KWJA | 係り受け・構造解析 | **未確認**（モデルごとに条件が異なる可能性） | ロードマップでは「サーバーサイド API またはローカル Python 環境」扱い。ブラウザ単体では対象外 |
| CaboCha | 係り受け | **未確認** | WASM 移植の可否・モデルサイズ未確認 |
| sentence-splitter / textlint エコシステム | 文分割・診断 | 既存依存の範囲。個別追加時は要確認 | 既に `@textlint/kernel` 等を利用 |
| 日本語 BERT / ELECTRA / RoBERTa 系（MLM・埋め込み） | 候補生成・意味類似度 | **未確認**（モデルごとに異なる） | ONNX 量子化サイズ・WebGPU 対応・推論速度は未検証 |
| 小型ローカル LLM（日本語モデル） | 文書き換え | **未確認** | サイズ・速度・品質・幻覚リスクの検証が必要 |

> ライセンス欄が「未確認」のものは、本調査で一次情報（配布元の LICENSE ファイル）を確認していない。導入判断前に必ず一次情報を確認する。

---

## 3. 候補生成と候補評価の分離

### 3.1 責務分離

現状は `findParaphraseCandidates` などが「生成」と（暗黙の）安全性フィルタを同時に行い、結果をそのまま `RawDiagnostic` にしている。これを次の 2 段に分ける。

```
CandidateGenerator（生成）
  ↓ Candidate[]（テキスト置換案 + 操作種別 + 根拠）
CandidateEvaluator（評価）
  ↓ EvaluatedCandidate[]（リスク・保護スパン検証・意味類似度・ランキング材料）
CandidatePresenter（提示）
  ↓ fixKind: 'suggestion' の Diagnostic（replacement + alternatives + 理由）
```

- **Generator**: 辞書・ルール・形態素・（将来）MLM など複数実装を差し替え可能にする。生成段階では「候補を出す」ことに集中し、意味保持の可否は断定しない。
- **Evaluator**: 生成元に依存しない共通の契約で、すべての候補に同じ安全検査を適用する。**失敗時は候補を落とす（fail-closed）**。警告付きで残すのは「意味リスク: 高」として明示できる場合のみ。
- **Presenter**: 既存の `Diagnostic` 契約（`replacement` / `alternatives`）へ変換する。`fixKind` は常に `'suggestion'` または `'none'` で、`'safe'` に昇格させない。

#### 候補データ型（提案）

```ts
type RefactorIntent =
  | 'meaning-preserving' // 意味保持（言い換え）
  | 'shorter'            // 短く
  | 'plainer'            // 平易
  | 'logical'            // 論理構成（分割・箇条書き・結論先出し）
  | 'formal'             // 丁寧・フォーマル
  | 'visual'             // 視覚化（箇条書き・表）

interface RefactorCandidate {
  readonly generatorId: string        // 'simple-ppdb' | 'redundancy' | ...
  readonly ruleId: string             // 例: 'wording/simple-ppdb'
  readonly start: number              // UTF-16
  readonly end: number
  readonly original: string
  readonly replacement: string
  readonly intent: RefactorIntent
  readonly spanScope: 'token' | 'phrase' | 'sentence' | 'paragraph'
  readonly evidence?: readonly string[] // 辞書の prob、ルール ID 等
}
```

`Candidate` は既存 `RawDiagnostic` と分離し、Evaluator を通ったものだけを Diagnostic 化する（`src/core/refactor/` 新設を想定）。

### 3.2 保護対象（Protected Spans）の抽出

既存の `MaskRegion`（code / url / metadata）と `MorphToken`（品詞詳細・品詞）を再利用し、候補の `[start, end)` とその周辺文から保護スパンを列挙する。

| 保護対象 | 抽出手掛かり（既存資産） | 検査内容 |
| --- | --- | --- |
| 数値 | 正規表現（全角/半角数字、漢数字は要検討）＋形態素 `数` | 原文と候補で数値の集合・各値が一致。桁区切り・小数・負号・範囲記号も保持 |
| 単位・スケール | 数値直後の語（%、円、件、ms、GB、万人 等）と `unit-notation-consistency.ts` の知見 | 数値と単位の対応を保持。単位表記の変更は別ルール扱い |
| 日付・時刻・曜日 | 日付パターン（`date-weekday.ts` 等）＋形態素 `数` | 年月日・期間・締切の値と順序を保持 |
| 固有名詞 | `MorphToken.posDetails` の `固有名詞`（Simple PPDB が既に除外） | 固有名詞スパンの文字列を変更しない |
| URL・コード・メタデータ | `ctx.maskRegions` / `maskedText` の `\uFFFF` 領域 | 候補範囲がマスク領域と重なる場合は棄却 |
| 技術用語・用語集 | `terminology` 設定（preferred/rejected）、`TermEntry`、英大文字略語 | 用語集の preferred 表記を別表記へ変える候補は棄却 |
| 引用・例示 | `maskHonorificQuotedExamples` 等の引用マスク | 引用内は候補対象外 |

**ハード制約（1 つでも違反したら棄却）**:
1. 保護スパン（数値・単位・日付・固有名詞・URL・コード・引用）の文字列が候補適用後も完全に残る。
2. 候補の `[start, end)` がマスク領域・引用領域と重ならない。
3. 原文と候補の間で、削除・追加された保護スパンがない。

### 3.3 意味・論理の保持チェック（ルールベース検証）

形態素解析結果（可能なら文単位のトークン列）と表層パターンから、次の特徴量を原文・候補で比較する。

| 観点 | 検出する手掛かり（日本語） | 判定 |
| --- | --- | --- |
| 否定 | 「ない」「ず」「ぬ」「ません」「非」「不」「無」「未」、二重否定パターン（`double-negative.ts`） | 否定の極性・個数が変われば**棄却または高リスク**。「ない」の有無だけでなく係り先の名詞/動詞も見る |
| 条件 | 「ば」「たら」「なら」「と」「場合」「とき」「時」「際」「条件」「前提」 | 条件節の数・条件表現が減る/増える場合は高リスク。A→B の含意が反転しないか |
| 例外 | 「ただし」「除く」「以外」「を除いて」「限り」「原則として」 | 例外表現が消えたら**棄却** |
| 主語・目的語 | 助詞「は」「が」「を」「に」の係り方、`ambiguous-subject.ts` の二重主語 | 主語/目的語の入れ替わり、助詞の欠落は高リスク。可能なら文節単位で比較 |
| 時制・相 | 「した」「している」「していた」「する」「する予定」「予定」「見込み」 | 過去/現在/未来・完了/進行・予定が変われば**棄却** |
| 義務・許可・推量の水準 | 義務: 「なければならない」「べき」「必要がある」「要る」／許可: 「してよい」「可能」「できる」／推量: 「かもしれない」「おそれ」「可能性」「はず」「らしい」「ようだ」 | 義務→推奨、可能→断定などの強度変化は高リスク。モダリティ強度を段階付けして比較 |
| 事実と推論 | 「思う」「考える」「と思われる」「とみられる」「という」「可能性」「推定」、`ambiguity.ts` の対象 | 推論表現を断定へ変える候補、事実を推量へ変える候補は高リスク |
| 比較・範囲 | 「以上」「以下」「未満」「超」「最大」「最小」「程度」「約」「未満」 | 範囲・比較の境界語が変われば**棄却** |
| 程度・数量 | 数値＋程度表現、`weak-specification.ts` の対象語 | 具体値を捏造する候補は棄却（候補生成側でも作らない） |

判定は 3 値とする:
- `pass`: 差分なし、または意味を変えない表記替えのみ。
- `warn`: 変化を検出したが意図的（例: 冗長短縮で丁寧さがわずかに下がる）として説明可能。`riskReasons` を付与して提示。
- `reject`: 保護対象・極性・条件・時制・義務水準のいずれかが壊れる。Diagnostic にしない。

### 3.4 構造比較

- **トークン列**: 原文・候補それぞれを形態素解析（再解析できない場合は文字 n-gram で代替）し、品詞列の編集距離・内容語の一致率を計算する。
- **文・節**: 文数、読点数、条件節数、括弧数を比較。文分割候補では「元の文が 1 文 → 2 文」になることを期待し、文数の増加を許容する（ただし文の内容語集合の和が元と一致することを確認）。
- **箇条書き化**: 列挙項目のテキスト集合が保存されていること（項目の欠落・重複がないこと）を確認する。`enumeration-provider.ts` は既に項目スパンを保持しているため、Evaluator で突き合わせ可能。
- **Markdown 構造**: 見出し・リスト・表・コードフェンスを跨ぐ候補は棄却。行頭記号や番号の整合（`list-count-mismatch.ts` の観点）を崩さない。

### 3.5 意味類似度と NLI

- **現実的な初期実装**: 文字 n-gram（Jaccard / コサイン）＋内容語（名詞・動詞・形容詞の lemma）の集合一致率を「表層類似度」として計算する。これは意味保持の証明ではなく、**大きな語彙の置換を検出するヒューリスティック**として使う。
  - 例: 内容語の一致率が閾値未満（例: 60%）なら「意味リスク: 高」。
  - 1 語置換の PPDB 候補では、置換語以外の内容語が 100% 一致することを確認する（同義語辞書としての妥当性は辞書の prob に依存する）。
- **埋め込み（embeddings）**: 導入できれば文ベクトルのコサイン類似度で候補を再ランキング・棄却できるが、モデルのライセンス・サイズ・日本語性能は**未検証**。初期実装では任意フック（`SemanticScorer` インターフェース）だけ用意し、未導入時は表層類似度にフォールバックする。
- **NLI（含意・矛盾判定）**: 「原文が候補を含意し、候補が原文を含意する（双方向含意）」ことを確認できれば理想的だが、ブラウザ内で動く日本語 NLI モデルは**未検証**。導入する場合も:
  - NLI は棄却根拠（矛盾・無関係）にのみ使い、**pass の根拠にはしない**（NLI の見逃しを考慮）。
  - 利用不可のときは「NLI 未実施」と明示し、ルールベース検査を主とする。
- **リスクの明示**: いずれのスコアも「意味が完全に同じ」と保証しない。Diagnostic のメッセージ／UI に「意味が変わらないことを確認してから適用してください」（既存 `enumeration-provider.ts` と同様の文言）を維持し、Evaluator の結果は `risk: 'low' | 'medium' | 'high'` と `riskReasons: string[]` で持つ。`high` は原則として候補から外すか、理由付きでのみ表示する。

### 3.6 評価結果の例（擬似コード）

```ts
interface EvaluationResult {
  readonly candidate: RefactorCandidate
  readonly decision: 'pass' | 'warn' | 'reject'
  readonly risk: 'low' | 'medium' | 'high'
  readonly riskReasons: readonly string[]   // 例: '否定表現が変化', '数値「30」が欠落'
  readonly semanticSimilarity: number | null // 表層類似度（0..1）。埋め込み未導入時も算出
  readonly structure: {
    readonly sentenceCountDelta: number
    readonly tokenEditRatio: number
    readonly protectedSpansPreserved: boolean
  }
}
```

`decision === 'reject'` の候補は Diagnostic を作らない。`warn` は `riskReasons` を message に含め、`pass` でも既存の確認文言は残す。

### 3.7 既存 Provider への適用イメージ

- `simple-ppdb-provider.ts`: 生成は現状維持。Evaluator で「候補スパンが保護対象でない」「置換後に否定語・条件語が増減しない」「内容語の一致」を確認。PPDB の `prob` が低い候補（例: 0.5 未満）はランキングで下げるか非表示にする（閾値はテストで決定）。
- `enumeration-provider.ts`: 項目の完全一致、保護スパン（数値・固有名詞）を含む項目がそのまま残ること、後続述語の助詞が保たれていることを確認。
- `sentence-split.ts`: 分割後の各文が空でないこと、分割で保護スパンが分断されないこと（現状 `\uFFFF` 境界チェックあり）、分割位置前後の否定・条件の係り先が変わらないことを確認。
- `duplicate-sentence.ts`: 削除候補は前後の文脈語（接続詞・指示語）が残らないことを確認。残る場合は warn または none に格下げ。

---

## 4. 候補ランキングと UX 提示

### 4.1 意図ラベル

候補ごとに意図を付与し、UI でラベル表示する。既存の `Diagnostic` は文字列候補しか持たないため、初期は `ruleId` とメッセージで意図を決め、将来的に `Candidate` 型（3.1）を Diagnostic に紐付ける。

| 意図ラベル | 例 | 主な生成元 |
| --- | --- | --- |
| 意味保持（言い換え） | 「温習」→「レビュー」 | Simple PPDB |
| 短く | 「事前にあらかじめ」→「事前に」 | redundancy, tautology |
| 平易 | 難語→日常語 | Simple PPDB（平易度辞書が必要） |
| 論理的 | 文分割、結論先出し、条件分離 | sentence-split, business-document-structure |
| フォーマル／丁寧 | 「致します」→「します」（逆方向の丁寧化は別） | redundancy, honorific 系 |
| 視覚的 | 箇条書き化、表形式 | enumeration, （将来）table |

### 4.2 ランキング

既存の `replacement`（第一候補）＋ `alternatives`（追加候補）の契約を維持し、Evaluator の結果から次のスコアで並べる。

```
score =
  intentMatch        // ユーザーが選択した意図（既定: meaning-preserving）への一致
+ confidence         // 辞書 prob やルールの確度（0..1）
+ readabilityGain    // 文長・複雑性スコアの改善（metrics/sentence-complexity.ts を再利用）
+ brevityGain        // 文字数の削減（短く意図のときのみ加点）
- semanticRisk       // low=0, medium=0.3, high=除外または大きく減点
- structurePenalty   // 文構造・Markdown 構造の変化量
- duplicatePenalty   // 既存候補との重複・類似
```

- 上位 1 件を `replacement`、残りを `alternatives` に入れる（最大 10 件、各 200 文字の既存上限を守る）。
- 同一スパンに複数ルールの候補がある場合は、リスクが低く意図が明確なものを優先し、重複候補は `fixCandidates()` で自然に除去される。
- `reject` は候補に含めない。`warn` は順位を下げ、理由をラベル表示する。
- スコアは決定的（乱数・時刻に依存しない）にし、テストで順序を固定する。

### 4.3 UX 提示

既存 `DiagnosticsPanel` の `AlternativePicker` と `DiffPreview` を拡張する形が最小コスト。

1. **複数候補の一覧**: `<select>` だけでなく、意図ラベル・短さ/平易さの変化・リスクバッジ（「要確認」「意味リスク: 中」）を候補ごとに表示する。
2. **変更前後の差分**: 既存の `DiffPreview` を候補選択に追従させる（既存動作）。保護スパン（数値・固有名詞）が差分に含まれないことを視覚的に確認できる。
3. **意図の切り替え**: 任意で「意味保持 / 短く / 平易 / 論理的 / 視覚的」のタブやフィルタを用意し、既定は「意味保持」。文書全体のリファクタリング一覧（DiagnosticsPanel のフィルタ）でも意図別に絞れるようにする。
4. **指標のプレビュー**: 適用前に文長・複雑性スコア・Smell 数の変化（例: 「複雑度 5.2 → 3.8」）を表示する。既存 `MetricsDashboard` / `sentence-complexity.ts` と接続する。
5. **明示適用と Undo**: 候補はクリック適用のみ。`suggestion` は Format Document・一括 Safe Fix の対象外を維持する。1 操作 = 1 Undo 単位（既存 `applyReplacement` 経路）。
6. **一括リファクタリング（将来）**: 「意味保持候補をまとめてプレビュー」する場合は、適用前に全候補の差分一覧とリスクを表示し、`safe` ではないため自動適用しない。競合範囲は `planSafeFixes` と同様の先勝ち/重なり除外ロジックを再利用する。
7. **説明可能性**: 各候補に生成元（辞書名/ルール ID）と評価理由（「数値・固有名詞を保持」「否定表現なし」等）を表示する。既存の `documentation` フィールド活用も検討する。

---

## 5. japanese_text 向けバックログ

優先度は「既存方針との整合性・実装コスト・ユーザー価値」で付ける。各項目は独立にリリース可能な単位とする。

### P0: 共通評価基盤 + 既存 NLP 候補の安全化

| ID | 作業 | 統合点（ファイル） | 受入テスト |
| --- | --- | --- | --- |
| P0-1 | `Candidate` / `EvaluationResult` 型と `CandidateEvaluator` の骨格を作る。保護スパン抽出（数値・単位・日付・固有名詞・URL・コード・引用・用語集）を実装 | 新規 `src/core/refactor/types.ts`, `protected-spans.ts`, `evaluator.ts`。入力に `RuleContext` 相当のマスク情報、`MorphToken[]`、用語集を使う。既存 `src/core/nlp/types.ts`, `src/core/types.ts`, `src/core/rules/fast/terminology.ts` を参照 | 数値「30%」・日付「2026年12月26日」・固有名詞「豊原区」・URL・コードを含む候補が変更されると `reject`。保護対象を含まない単語置換は `pass`。テストは `tests/refactor/evaluator.test.ts` |
| P0-2 | 否定・条件・例外・時制・義務/推量の特徴量比較を Evaluator に追加 | `src/core/refactor/semantic-guards.ts`。既存パターン（`double-negative.ts`, `weak-specification.ts`, `unclear-requirement.ts`, `ambiguity.ts`）の語彙を参照 | 「ない」の追加/削除で `reject`、「可能性がある」→「ある」で高リスク、「ただし」削除で `reject`、時制「した」→「する」で `reject`、義務「べき」→「できる」で高リスク |
| P0-3 | Simple PPDB 候補を Evaluator 経由にする。低確度候補の足切りとリスク理由付与 | `src/core/nlp/simple-ppdb-provider.ts`, `src/state/nlp-controller.ts` | 既存テスト `tests/nlp/simple-ppdb-provider.test.ts` の期待値を維持しつつ、固有名詞・数値・否定内の語が候補にならないケースを追加。`fixKind` が常に `suggestion` であること、`collectSafeFixes` に含まれないことを検証 |
| P0-4 | `enumeration-provider.ts` の出力を Evaluator で検証（項目欠落・保護スパン分断なし） | `src/core/nlp/enumeration-provider.ts`, `src/state/nlp-controller.ts` | 数値・固有名詞を含む列挙は項目が原文どおり残る。項目数が変わらない。`suggestion` のみ。`tests/nlp/enumeration-provider.test.ts`（既存があれば拡張、なければ新規） |

### P1: 候補品質・ランキング・UX

| ID | 作業 | 統合点（ファイル） | 受入テスト |
| --- | --- | --- | --- |
| P1-1 | 意図ラベルとランキング関数を実装。`replacement`/`alternatives` の並びをスコアで決定（決定的） | 新規 `src/core/refactor/ranking.ts`。`simple-ppdb-provider.ts`, `sentence-split.ts`, `redundancy.ts` から利用。`fixCandidates` は既存のまま | 同一入力で順序が安定。`warn` が `pass` より下位。`reject` が含まれない。最大 10 件・200 文字上限を守る |
| P1-2 | 文分割候補の評価強化（分割後の文長・保護スパン分断なし・条件/否定の係り先） | `src/core/rules/fast/sentence-split.ts`, `src/core/refactor/evaluator.ts` | 分割後に数値や固有名詞が途中で切れない。条件節の途中で分割しない。既存 `tests/rules/sentence-split.test.ts` の全ケースが維持される |
| P1-3 | 重複文削除の安全化（前後文に接続詞・指示語が残る場合は `warn` または `none`） | `src/core/rules/fast/duplicate-sentence.ts` | 重複文の前後に「また」「この」等が残る入力で自動候補にしない/警告付き。単純重複は従来どおり `suggestion` |
| P1-4 | 名詞化動詞の限定的置換候補（「確認を実施する」→「確認する」等、助詞が単純な形のみ） | `src/core/rules/fast/nominalized-action.ts`, `src/core/refactor/` | 「情報の確認を実施する」は置換候補を出さない（既存の安全原則）。「確認を実施する」単独は suggestion を 1 件返し `fixKind !== 'safe'`。人称・敬体は保持 |
| P1-5 | UI: 候補ごとの意図・リスク理由・指標変化を `AlternativePicker` に表示 | `src/components/DiagnosticsPanel.tsx`、必要なら `src/core/refactor/presentation.ts`。`DiffPreview` は既存を再利用 | 候補選択で差分が追従。リスク理由が表示される。`safe` 以外で一括適用ボタンが出ない。E2E/コンポーネントテストで確認 |
| P1-6 | 意図フィルタ（意味保持/短く/平易/論理的/視覚的）を DiagnosticsPanel に追加 | `src/components/DiagnosticsPanel.tsx`, `src/core/rules/smell-mapping.ts`（必要なら意図メタデータ追加） | フィルタ切替で該当候補のみ表示。デフォルト「意味保持」で従来の表示が維持される |

### P2: 新規リファクタリング操作（安全な範囲で段階導入）

| ID | 作業 | 統合点（ファイル） | 受入テスト |
| --- | --- | --- | --- |
| P2-1 | 冗長短縮辞書の拡充（suggestion のみ、保護スパン検査付き） | `src/core/rules/fast/redundancy.ts` | 追加エントリごとに positive/negative ケース。safe 昇格は表記ゆれのみ。引用・コード内は対象外。同一スパン重複なし |
| P2-2 | 不自然な助詞・語順の「診断のみ」ルール追加（置換なし） | `src/core/rules/fast/` 新規（例 `particle-misuse.ts`）、`registry.ts`, `smell-mapping.ts` | 誤検出を抑えた限定パターン。`fixKind: 'none'`。既存プロファイル（General/Technical/Strict/Minimal）の有効/無効をテスト |
| P2-3 | 段落分割候補（長い段落を話題転換点で 2 段落に） | 新規 `src/core/rules/fast/paragraph-split.ts` または NLP Provider。既存 `paragraph-density.ts`, `sentence-split.ts` の境界判定を再利用 | 見出し・リスト・引用・コードを跨がない。段落数が 1→2 になる。`suggestion` のみ。Markdown 構造が壊れない |
| P2-4 | 用語説明追加候補（用語集の初出略語に正式名称を併記するテンプレート提案） | `src/core/rules/fast/excessive-abbreviation.ts`, `terminology.ts`, 用語集 | 既に説明済みなら出さない。挿入文は suggestion。本文の略語自体は変更しない |
| P2-5 | 曖昧要求の具体化テンプレート（「期限: 」「条件: 」等の空欄挿入候補、値は捏造しない） | `src/core/rules/fast/weak-specification.ts`, `unclear-requirement.ts` | 候補は空欄テンプレートのみで数値・日付を生成しない。`suggestion` のみ。コード・引用内は対象外 |
| P2-6 | 表形式化・文結合・条件分離・語順変更の実現可能性調査（係り受け/埋め込み/NLI のブラウザ内モデル調査を含む） | 調査ドキュメント（`docs/research/`）のみ。実装しない | ライセンス・モデルサイズ・推論速度・精度の一次情報を整理。導入可否の判断基準を記載 |
| P2-7 | 任意の外部 LLM 連携（オプトイン）の設計メモ。既定は無効・本文送信の明示同意・送信前プレビュー | 実装は行わず設計のみ。既存 README の方針改定が必要か確認 | 既定でネットワーク送信が発生しないこと。同意なしに送信しないこと。設計レビューのみ |

### テスト方針（共通）

- **保護対象の回帰テスト**: 数値（整数・小数・全角・範囲）、単位（%、円、件、ms、GB）、日付（和暦/西暦・曜日）、固有名詞、URL、コードブロック、インラインコード、引用、用語集 preferred 表記の各ケースで、Evaluator が棄却または保持を返すことを表形式で検証する。
- **意味保持の回帰テスト**: 否定（「ない」の増減、二重否定）、条件（ば/たら/場合/とき）、例外（ただし/除く）、主語目的語（は/が/を）、時制（した/する/している/予定）、義務水準（べき/必要/できる/可能性）、事実と推論（と思われる/断定）ごとに positive / negative を 1 件以上。
- **既存契約の維持**: `fixKind === 'suggestion'` の候補が `collectSafeFixes` / `formatDocument` に適用されないこと。`fixCandidates` の順序・重複排除。`alternatives` の上限（10 件・200 文字）。
- **決定論性**: 同一入力・同一辞書で Diagnostic の順序と ID が安定すること（既存の `ruleId@start-end-index` 方式に従う）。
- **fail-closed**: 辞書ロード失敗・Evaluator 例外・NLI/埋め込み未導入時に、候補を出さないかルールベース結果へフォールバックし、誤って `pass` にしないこと。
- **オフライン**: NLP Worker や辞書取得に失敗しても既存 Fast ルールの診断が継続すること（既存 `ensureSimplePpdbDictionary` の `.catch(() => null)` 方針を踏襲）。

### 実装順序の目安

1. P0-1, P0-2（Evaluator と保護スパン）
2. P0-3, P0-4（既存 Provider の接続）
3. P1-1, P1-2, P1-3（ランキングと既存候補の品質改善）
4. P1-5, P1-6（UI 表示・意図フィルタ）
5. P1-4, P2-1〜P2-5（新規操作を安全な範囲で追加）
6. P2-6, P2-7（調査・設計のみ）

---

## 6. 未確認事項（Unknown）

- Lindera 本体・Sudachi 同義語辞書・Japanese WordNet・Juman++・GiNZA/KWJA・CaboCha の正確なライセンス条件とバージョン（一次情報未確認）。
- 日本語 MLM / 埋め込み / NLI / 小型ローカル LLM のブラウザ内（WASM/WebGPU）推論の実現性、モデルサイズ、速度、精度、ライセンス（未検証）。
- 係り受け解析をブラウザ内で実用的に動かせる小型モデルの有無（未検証）。
- Simple PPDB の `prob` 閾値の最適値（0.3 でビルド済みだが、UI で足切りする閾値はテストで決める必要がある）。
- Simple PPDB が「難語→平易語」の方向を保証するか（辞書由来のため、平易度スコアは別途必要。未検証）。
- 埋め込み/NLI を導入した場合の、日本語文章における閾値・キャリブレーション（未検証）。
- 外部 LLM 連携を将来許可する場合のポリシー変更の要否（現行 README は「LLM 不使用・本文非送信」を明記）。

---

## 7. 参照した既存ファイル

- `src/core/types.ts` — `Diagnostic`, `RawDiagnostic`, `FixKind`, `RuleContext`
- `src/core/diagnostic-fixes.ts` — `fixCandidates`, `planSafeFixes`
- `src/core/formatter/formatter.ts`, `src/core/formatter/lint-safety.ts` — Safe Fix 限定契約
- `src/core/config/schema.ts` — `MAX_ALTERNATIVES_COUNT`, `MAX_ALTERNATIVE_LENGTH`, `NlpSuggestionSettings`
- `src/core/nlp/simple-ppdb-provider.ts`, `src/core/nlp/enumeration-provider.ts`, `src/core/nlp/noun-chain-provider.ts`, `src/core/nlp/particle-repetition-provider.ts`, `src/core/nlp/types.ts`
- `src/state/nlp-controller.ts` — NLP Worker 結果の統合・ライセンスゲート・revision 破棄
- `src/core/rules/fast/redundancy.ts`, `sentence-split.ts`, `duplicate-sentence.ts`, `nominalized-action.ts`, `double-negative.ts`, `tautology.ts`, `ambiguity.ts`, `ambiguous-subject.ts`, `weak-specification.ts`, `unclear-requirement.ts`, `unresolved-reference.ts`, `excessive-abbreviation.ts`, `business-document-structure.ts`
- `src/core/rules/smell-mapping.ts` — Prose Smell とルール ID の対応
- `src/components/DiagnosticsPanel.tsx`, `src/state/actions.ts` — 複数候補ピッカー、差分表示、Quick Fix 適用
- `src/assets/simple-ppdb.json` — Simple PPDB メタデータ（CC BY-SA 3.0、帰属表示）
- `docs/vision/schneewrite-roadmap.md`, `docs/business-writing-review-plan.md` — 既存ロードマップと方針
- `tests/nlp/simple-ppdb-provider.test.ts`, `tests/rules/sentence-split.test.ts` ほか — 既存テスト方針
