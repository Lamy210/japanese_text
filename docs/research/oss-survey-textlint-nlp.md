# 日本語文章補正・解析 OSS 調査: textlint エコシステム / 校正エンジン / 形態素解析・NLP

- 調査日（アクセス日）: **2026-12-26**（UTC）
- 対象リポジトリ: `/Users/lamy210/dev/github/japanese_text`（SchneeWrite / Japanese Writing Toolkit）
- 目的: ブラウザ完結・LLM 不使用・local-first の方針に照らし、日本語の文章補正・解析に使える OSS を調査し、既存機能との重複、ライセンス、ブラウザ適合性、統合コストを比較する。
- 調査方法: GitHub REST API（`gh api`）、npm registry、PyPI、Hugging Face API、各プロジェクトの公式 README・LICENSE・公式サイトを一次情報として取得。GitHub の Stars / 最終リリース / 最終コミットはすべて 2026-12-26 時点の値。性能は原則として上流の公表値であり、本リポジトリ上での独自ベンチマークは実施していない（未計測は `Unknown`）。
- 注意: ライセンス記述は調査時点の要約であり法的助言ではない。辞書・モデルの再配布条件は本文・NOTICE・上流の追加条項を法務確認すること。

---

## 1. エグゼクティブサマリー

1. **既存基盤はすでに textlint と Lindera を採用済み**。`@textlint/kernel` 15.8.0 を Web Worker 上の Deep Engine で動かし、`textlint-rule-sentence-length` / `no-nfd` / `no-hankaku-kana` の3ルールをラップしている。NLP は `lindera-wasm` 7.4.2 + ユーザー手動インポートの IPADIC を使う。新規追加の中心は「既存 76 個の組み込みルール + textlint 3 + NLP 4」と重複しないルールの取捨選択になる。
2. **ルール単体で最も追加価値が高いのは `textlint-rule-ja-no-abusage`**（「適応/適用」「可変する」「値を返却する」等の誤用）。ただし `kuromojin` 依存で IPADIC の NOTICE が増えるため、PoC 後に条件付き採用とする。`ja-no-redundant-expression` や技術文書プリセットは既存ルールとの重複が大きいので cherry-pick が前提。
3. **ブラウザ適合と追加価値のバランスが良い新規候補**は、`sentence-splitter`（文分割 AST）、`preset-ja-spacing` の未実装ルール、`@textlint-ja/textlint-rule-preset-ai-writing`（AI っぽい記述パターン、regex のみ）、`Vale` の公式 WASM（カスタム YAML ルール基盤）。ただし Vale は日本語向け組み込みルールを持たず、自前ルール作成が前提。
4. **Python / Java / ネイティブ C++ の高機能解析器は、ブラウザ埋め込みの観点では不採用**。GiNZA・KWJA・Stanza・KNP・Juman++・MeCab・UniDic・Sudachi.rs・Janome は品質や機能は魅力的だが、実行環境・モデル/辞書サイズ・ライセンスのいずれかが local-first ブラウザ実行と相容れない。LanguageTool も Java サーバー/リモート API 前提で不採用。RedPen と kuromoji.js は保守停滞のため不採用。
5. **ライセンス上の要注意点**は IPADIC（NAIST 条項付き、本プロジェクトでは再配布未承認）と、UniDic 現代語（GPLv2/LGPLv2.1/BSD のトリプル）・歴史/方言 UniDic（CC BY-NC-SA 4.0）の区別。KWJA の一部モデルと Stanza の日本語モデルは CC BY-SA 4.0。GPL 系は BSD 等の選択肢があるなら再配布時に BSD を選ぶのが安全。
6. **次にやるべきことは、新規カタログを増やすことではなく「ブラウザ対応ルールのオンボーディング検証」**。具体的には (a) Lindera/IPADIC のライセンスとバージョン固定、(b) textlint ルール追加ハーネスで `ja-no-abusage` + 未実装 spacing ルールを試す、(c) `sentence-splitter` を既存文分割と比較、(d) `prh` のブラウザ内 YAML ルールパック PoC、(e) `preset-ai-writing` の任意プロファイル評価、の5つ。

---

## 2. 既存 `japanese_text` のベースライン（重複判定の前提）

ソース確認（`package.json` / `src/core/rules` / `src/core/nlp` / `src/core/engine/textlint-adapter.ts`、2026-12-26）:

- 既存ルール ID は、`src/core/rules` 配下のリテラル定義で **組み込み 76 個**（一意 ID）、**textlint ラップ 3 個**（`style/sentence-length`, `typography/nfd`, `typography/hankaku-kana`）、**NLP プロバイダ 4 個**（`wording/simple-ppdb`, `style/enumeration-list`, `wording/particle-repetition-morph`, `style/noun-chain-morph`）の計 83。
- 主な既存カテゴリ:
  - 表記・組版: 句読点、空白、括弧、全角/半角、見出し、Markdown 構造、日付/単位/版表記、NFD、半角カナ、不可視文字
  - 文体・語彙: 敬語、二重敬語、二重否定、ら抜き、さ入れ、曖昧表現、弱い規定表現、丁寧要求、名詞化表現、重複表現、同義反復、NG ワード、用語統一、誤字辞書
  - 構造・読解: 文長、読点、漢字連続、助詞連鎖、文分割候補、箇条書き化候補、段落密度、文重複、逆転範囲、表・参照・引用
  - 一貫性: 文体混在（段落内・段落間）、表記ゆれ、日付曜日、接続詞密度
- 既存 textlint アダプタは `@textlint/kernel` をブラウザ Worker 上で実行し、CJS/ESM の `default` 入れ子を吸収し、診断の UTF-16 オフセットとサロゲート境界を正規化する。textlint の Fix は自動適用せず Suggestion 扱い。
- NLP は `lindera-wasm` 7.4.2（npm 最新は 7.4.3）+ ユーザーが設定画面から手動インポートする IPADIC（`lindera-ipadic-7.4.2.zip`, 10,519,913 bytes, SHA-256 ピン留め、OPFS 保存）で動作。IPADIC の再配布ライセンス/NOTICE は未確定（`docs/analysis-packs/ap11b-offline-release-acceptance.md`）。
- 参考: `src/core/rules/fast/mixed-tone.ts` の「kuromojin 依存ルールは辞書ダウンロードが必要」というコメントは、**kuromojin 3.1.0 では辞書同梱（`dict/kuromojin.dict` 4,835,848 bytes）になったため前提が古い**。採用判断時はコメントではなく実パッケージを確認すること。

---

## 3. 候補プロファイル（29 件）

表記は共通して次の項目: 公式 URL / 目的・検出対象 / 指標 / ライセンス / ブラウザ・WASM・WebGPU / TypeScript 統合 / サイズ・速度 / 統合工数 / 既存機能との重複 / 依存・セキュリティリスク。

### A. textlint エコシステム

#### 1. textlint / @textlint/kernel

- **公式 URL**: https://github.com/textlint/textlint （https://textlint.org）
- **目的・検出対象**: 自然言語向けのプラガブル Linter フレームワーク。本体に校正ルールはなく、ルール・プラグイン・フィルタを組み合わせる。Markdown / テキストを AST として扱い、`--fix` による修正も提供。
- **指標（2026-12-26）**: GitHub Stars **3,233** / 最新リリース **v16.2.1**（2026-12-24）/ 最終コミット **2026-12-25** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。ルールごとにライセンスは別。商用利用・再配布可（著作権表示・MIT 条項の同梱）。
- **ブラウザ / WASM / WebGPU**: 既存プロジェクトが `@textlint/kernel` を Web Worker 上で実行済み。CLI は Node.js 前提（`node >=22.12.0`）だが、kernel はブラウザバンドル可能。WASM/WebGPU は使わない。
- **TypeScript 統合**: 本体・kernel とも TypeScript。`TextlintKernelRule` 等の型あり。既存アダプタが CJS interop を解決済み。ただし本プロジェクトは 15.8.0 で、最新 16.2.1 との差分がある。
- **サイズ・速度**: npm `textlint` 16.2.1 unpacked 290,827 bytes（依存込みではない）。`@textlint/kernel` 15.8.0 unpacked 407,352 bytes。実行速度はルール依存で未計測（本アプリの既存ベンチは `bun run bench:analysis` と dev ブラウザベンチ）。
- **統合工数**: **低〜中**（新ルール追加はローダー登録とメタデータ追加。15.8.0→16.2.1 更新は PoC 必要）。
- **既存機能との重複**: 既存の中核。3 ルールラップ済み。
- **依存・セキュリティリスク**: 依存ツリーが大きい。CLI 側には `@modelcontextprotocol/server` も追加されているため、ブラウザでは kernel のみを import し CLI 依存を持ち込まない。ルールは動的 import + try/catch で隔離済み。npm audit と lockfile 固定を継続。

#### 2. textlint-rule-preset-ja-technical-writing

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-preset-ja-technical-writing
- **目的・検出対象**: 技術文書向けプリセット。README 上 **23 ルール**（文長 100 字、読点/カンマ上限、漢字連続 6、漢数字/算用数字、ですます/である統一、文末「。」、二重否定、ら抜き、逆接「が」連続、同一接続詞連続、同一助詞連続、NFD、制御文字、ゼロ幅スペース、感嘆符/疑問符、半角カナ、弱い表現、同一語連続、誤用、冗長表現、不自然なアルファベット、括弧の対応）。
- **指標**: Stars **573** / 最新 **v12.1.0**（2026-11-22）/ 最終コミット **2026-11-23** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。ただし依存に `textlint-rule-ja-no-abusage`（kuromojin 経由で IPADIC）を含むため、間接的に kuromojin の MIT AND Apache-2.0 と IPADIC NAIST NOTICE が付随する。
- **ブラウザ / WASM / WebGPU**: textlint kernel 経由で実行可能。kuromojin 依存ルール（誤用・冗長表現・文体統一など）は同梱辞書（4.84MB）をブラウザで読む。WASM/WebGPU 不要。
- **TypeScript 統合**: textlint ルールとして接続可能。プリセットは複数ルールを束ねるため、既存アダプタの「1 ルール = 1 loaders」構造をプリセット対応に拡張するか、個別ルールを直接登録する。
- **サイズ・速度**: プリセット本体 34,476 bytes（unpacked）。依存に kuromojin 5,099,054 bytes（unpacked）等。実行速度は Unknown。
- **統合工数**: **中**。20 を超えるルールの ID・オプション・重複除外の設計が必要。
- **既存機能との重複**: **高**。文長、NFD、半角カナ、読点、漢字連続、ですます/である、二重否定、ら抜き、文重複、曖昧表現、冗長表現の多くが既存ルールと重なる。未カバーは「助詞連続」「同一語連続」「不自然なアルファベット」「括弧の不一致」「感嘆符/疑問符」など。
- **依存・セキュリティリスク**: 20 超のルールと kuromojin を引き込むため依存ツリーが大きい。一部ルールは旧メジャーの `textlint-rule-prh` に依存。プリセット一括導入ではなく個別採用が安全。

#### 3. textlint-rule-preset-JTF-style

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-preset-JTF-style
- **目的・検出対象**: JTF 日本語標準スタイルガイド（翻訳用、第2.2版）準拠のスタイルチェック。`src` に **37 個のルールファイル**（`index.js` / `dict` / `util` を除く）。句読点、全角/半角、記号、単位・数値、スペース、見出し・箇条書き、文体などの表記統一。多くのルールが fixable。
- **指標**: Stars **221** / 最新 **v3.1.1**（2026-12-22）/ 最終コミット **2026-12-22** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。商用可。ルール群は主に正規表現ベースで、重い辞書依存はない。
- **ブラウザ / WASM / WebGPU**: textlint kernel 経由で実行可能。WASM/WebGPU 不要。
- **TypeScript 統合**: textlint ルール。npm パッケージ名は小文字の `textlint-rule-preset-jtf-style`（大文字混在名は 404）。
- **サイズ・速度**: npm unpacked 597,515 bytes。速度は Unknown（正規表現中心で比較的軽量と推定されるが未計測）。
- **統合工数**: **中**。JTF の項目番号付きルールから、既存の句読点・空白・単位・日付ルールと重ならないものを選ぶ必要がある。
- **既存機能との重複**: **中〜高**。句読点、記号、数値/単位、空白、表記統一は既存と重複。JTF 固有の細かい記号・見出し・番号表記のルールに追加価値。
- **依存・セキュリティリスク**: 正規表現ルール中心。依存は比較的小さいが、37 ルールを一括有効化すると誤検知・既存ルールとの二重報告が増える。

#### 4. textlint-rule-preset-ja-spacing

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-preset-ja-spacing
- **目的・検出対象**: 日本語のスペース・記号周りのスタイル統一。全角/半角間スペース、全角同士のスペース、カタカナ語間の中黒/半角スペース、括弧内外、スラッシュ前後、感嘆符・疑問符後の全角スペース、インラインコード/強調/リンク/強強調の前後スペースなど 11 ルール。
- **指標**: Stars **107** / 最新 **v3.1.0**（2026-11-15）/ 最終コミット **2026-11-15** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。商用可。
- **ブラウザ / WASM / WebGPU**: textlint kernel 経由。辞書不要、正規表現中心。WASM/WebGPU 不要。
- **TypeScript 統合**: textlint ルール。個別サブパッケージのみの導入も可能。
- **サイズ・速度**: プリセット本体 10,470 bytes（unpacked）。軽量。速度は Unknown。
- **統合工数**: **低〜中**（使うルールだけ個別導入できる）。
- **既存機能との重複**: **中**。全角空白・不要スペース・括弧・句読点は既存にあるが、**インラインコード/リンク/強調/強強調の前後**、**感嘆符・疑問符直後の全角スペース**、**カタカナ語間の中黒**は既存に薄い領域。
- **依存・セキュリティリスク**: 小さい。ただし既存の空白ルールと同時有効化すると二重診断や Safe Fix 競合が起きるため、overlap 除外と fixKind の整合が必要。

#### 5. textlint-rule-preset-ja-engineering-paper

- **公式 URL**: https://github.com/kn1cht/textlint-rule-preset-ja-engineering-paper
- **目的・検出対象**: 日本語の工学系論文向け。ひらがな推奨の副詞・形式名詞・補助動詞、同義語の表記ゆれ、prh 辞書、句読点統一（既定は全角ピリオド/カンマ）、SI 単位以外の禁止。
- **指標**: Stars **35** / 最新 **v2.0.0**（2026-12-06）/ 最終コミット **2026-12-06** / 状態: 低〜中（ニッチ）。
- **ライセンス・商用/再配布**: MIT。ただし `sudachi-synonyms-dictionary`（Apache-2.0, unpacked 29,663,782 bytes）を含み、同辞書は SudachiDict 由来で UniDic/NEologd 等の NOTICE を伴う。
- **ブラウザ / WASM / WebGPU**: textlint kernel 経由で実行可能だが、同義語辞書 29.7MB と prh を含むためバンドルが重い。
- **TypeScript 統合**: textlint ルール。
- **サイズ・速度**: プリセット本体 37,885 bytes。依存の同義語辞書が約 29.7MB（unpacked）。速度は Unknown。
- **統合工数**: **中〜高**（ニッチな論文向けで、既存の単位・用語ルールとの調整が必要）。
- **既存機能との重複**: **中**。単位表記・用語統一・表記ゆれと重複。ひらがな推奨（副詞・形式名詞・補助動詞）は既存にないが、対象が学術論文に限定される。
- **依存・セキュリティリスク**: 29.7MB の辞書依存と prh により、ブラウザ初期ロードと依存攻撃面が増える。ニッチ用途の割にコストが高い。

#### 6. textlint-rule-ja-no-redundant-expression

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-ja-no-redundant-expression
- **目的・検出対象**: 冗長表現の検出。6 辞書パターン（「すること[助詞]可能/できる」「であると言えます」「であると考えている」「サ変名詞+を行う/実行」等）。
- **指標**: Stars **30** / 最新 **v4.0.2**（2026-11-22）/ 最終コミット **2026-11-22** / 状態: 活発（小規模ルール）。
- **ライセンス・商用/再配布**: MIT。kuromojin 依存（IPADIC NAIST NOTICE）。
- **ブラウザ / WASM / WebGPU**: textlint kernel + kuromojin で実行可能。WASM/WebGPU 不要。
- **TypeScript 統合**: textlint ルール。kuromojin のトークンを使う形態素マッチ。
- **サイズ・速度**: 86,016 bytes（unpacked）。kuromojin 5.1MB を別途ロード。速度は Unknown。
- **統合工数**: **低〜中**（ルール追加は容易だが、既存の冗長表現・名詞化表現との重複整理が必要）。
- **既存機能との重複**: **高**。既存の `wording/redundancy`、`wording/nominalized-action`、`wording/tautology`、`wording/repeated-phrase` とコンセプトが重なる。
- **依存・セキュリティリスク**: kuromojin の依存と IPADIC NOTICE、morpheme-match 系。ルール自体は小さい。

#### 7. textlint-rule-ja-no-abusage

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-ja-no-abusage
- **目的・検出対象**: 日本語のよくある誤用。形態素パターンと prh 辞書の併用で「適応/適用」「可変する」「値を返却する」「例外を補足する」「ずらい→づらい」等を検出。
- **指標**: Stars **30** / 最新 **v3.0.1**（2026-11-22）/ 最終コミット **2026-11-22** / 状態: 活発（小規模ルール）。
- **ライセンス・商用/再配布**: MIT。kuromojin 同梱辞書（IPADIC NAIST NOTICE）と `textlint-rule-prh` ^5.3 に依存。
- **ブラウザ / WASM / WebGPU**: textlint kernel + kuromojin 3.1.0 で実行可能（kuromojin はブラウザ対応・辞書同梱）。WASM/WebGPU 不要。
- **TypeScript 統合**: textlint ルール。kuromojin のトークンと morpheme-match を使用。
- **サイズ・速度**: パッケージ 52,420 bytes（unpacked）+ kuromojin 5.1MB。速度は Unknown。
- **統合工数**: **低〜中**。ルール登録、辞書 NOTICE、既存の誤字・用語統一との重複テストが必要。
- **既存機能との重複**: **中**。`wording/common-typo` / `wording/terminology` と一部重なるが、**誤用（漢字選択・用語の使い方）**は既存辞書ではカバーしきれない追加価値がある。
- **依存・セキュリティリスク**: 依存は小さめ。prh が旧メジャー（^5.3）なので、直接 prh を採用する場合は重複バージョンに注意。

#### 8. textlint-rule-prh

- **公式 URL**: https://github.com/textlint-rule/textlint-rule-prh
- **目的・検出対象**: prh の YAML ルール辞書を使った表記統一・誤字修正・用語置換。`rulePaths`（ファイルパス）と `ruleContents`（YAML 文字列）の両方をサポート。
- **指標**: Stars **98** / 最新 **v6.1.1**（2026-10-16）/ 最終コミット **2026-11-15** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。ユーザー辞書の権利は利用者側。prh は MIT。
- **ブラウザ / WASM / WebGPU**: 課題あり。ルールは `node:path` / `node:os` を import し、モジュール読み込み時に `os.homedir()` を呼ぶ。`ruleContents` でファイル I/O を避けても Node API のシム/エイリアスが必要。そのままブラウザ Worker では動かない可能性が高い。WASM なし。
- **TypeScript 統合**: textlint ルール。ただしブラウザビルドには Vite の alias/polyfill か、`prh.fromYAML` を直接呼ぶ独自ラッパーが必要。
- **サイズ・速度**: 50,097 bytes（unpacked）。依存に `@babel/parser`（JS コードコメント検査用）、`prh`、`textlint-rule-helper` 等。辞書サイズ次第で実行コストが増える。
- **統合工数**: **中**（Node API のブラウザ対応が主な作業）。
- **既存機能との重複**: **中**。既存の `terminology` / `ng-word` / `common-typo` と目的が近いが、YAML で正規表現・置換・文脈を書ける点は表現力が高い。
- **依存・セキュリティリスク**: `@babel/parser` が依存に入る点がやや重い。ユーザー定義 YAML の複雑な正規表現による ReDoS、辞書サイズ制限、置換の安全境界（Safe Fix にしない）が必要。

#### 9. prh

- **公式 URL**: https://github.com/prh/prh
- **目的・検出対象**: 校正ヘルパー。YAML で `expected` / `pattern` / `regexpMustEmpty` 等のルールを定義し、CLI またはライブラリとしてテキストを検査・置換。textlint-rule-prh のエンジン。
- **指標**: Stars **299** / 最新 **v7.0.0**（2026-11-07）/ 最終コミット **2026-11-08** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。TypeScript 実装で `.d.ts` 同梱（`types: ./lib/index.d.ts`）。
- **ブラウザ / WASM / WebGPU**: 公式のブラウザサポート表明なし。`fromYAML` などコア API はバンドル可能な可能性があるが、ファイル読み込み API は Node 前提。要検証。WASM なし。
- **TypeScript 統合**: TypeScript で型定義あり。直接 import してルール適用するラッパーを書ける。
- **サイズ・速度**: npm unpacked 292,131 bytes。依存は `diff`、`js-yaml`、`commander`。速度は辞書・入力依存で Unknown。
- **統合工数**: **中**（ブラウザシム、ルールスキーマ検証、既存用語集との統合設計）。
- **既存機能との重複**: **中**。既存 `terminology` を YAML ルールで拡張・置換する選択肢。ただし既存の用語集 UI と二重化しないよう、どちらかを正とする必要がある。
- **依存・セキュリティリスク**: `js-yaml` の安全な読み込み、ユーザー YAML のサイズ/正規表現制限、置換結果の自動適用禁止（Safe Fix 原則）が必要。

#### 10. @textlint-ja/textlint-rule-preset-ai-writing

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-preset-ai-writing
- **目的・検出対象**: AI が生成した文章に現れやすい記述パターンの検出。5 ルール: `no-ai-list-formatting`（絵文字・太字ラベル列挙など）、`no-ai-hype-expressions`、`no-ai-emphasis-patterns`、`no-ai-colon-continuation`、`ai-tech-writing-guideline`。
- **指標**: Stars **1,171** / 最新 **v1.7.2**（2026-11-23）/ 最終コミット **2026-11-23** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。textlint 15.1.0 以上が必要（既存 kernel 15.8.0 は条件を満たす）。
- **ブラウザ / WASM / WebGPU**: 正規表現のみ・辞書不要の純 TypeScript。textlint kernel 経由で軽量に動く。WASM/WebGPU 不要。ブラウザ適合性は高い。
- **TypeScript 統合**: 型定義あり。スコープ付きパッケージ名 `@textlint-ja/textlint-rule-preset-ai-writing` が現行。**旧スコープなし `textlint-rule-preset-ai-writing` は v1.1.0（2025-06-29）で別物**なので混同しない。
- **サイズ・速度**: 187,908 bytes（unpacked）。軽量で実行も高速と推定（未計測）。
- **統合工数**: **低**（専用プリセットを任意プロファイルとして追加し、既定 OFF にできる）。
- **既存機能との重複**: **低**。既存の冗長表現・文体ルールとは着眼点が異なる。ただし「AI っぽさ」は主観的で誤検知が起きやすいため、既定 ON には不向き。
- **依存・セキュリティリスク**: 依存は `@textlint/regexp-string-matcher` と `textlint-util-to-string` のみで小さい。正規表現パターンの保守と誤検知評価が主なリスク。

#### 11. textlint-rule-preset-japanese

- **公式 URL**: https://github.com/textlint-ja/textlint-rule-preset-japanese
- **目的・検出対象**: 一般的な文書向けの低誤検知プリセット（12 ルール）。読点上限、逆接「が」連続、同一接続詞連続、二重否定、二重助詞、文長、ら抜き、ですます/である混在、NFD、制御文字、ゼロ幅スペース、康熙部首。空白などスタイル系は含めない方針。
- **指標**: Stars **130** / 最新 **v10.1.0**（2026-11-22）/ 最終コミット **2026-11-22** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。kuromojin 依存のルール（文体混在・助詞連続等）を含む。
- **ブラウザ / WASM / WebGPU**: textlint kernel + kuromojin で実行可能。
- **TypeScript 統合**: textlint ルール。
- **サイズ・速度**: 13,455 bytes（unpacked）+ kuromojin 5.1MB。速度は Unknown。
- **統合工数**: **低〜中**。
- **既存機能との重複**: **非常に高い**。含まれる 12 ルールのほぼ全てが、既存の独自ルールまたは技術文書プリセットと重複する。既存の文体混在ルールはすでに kuromojin 非依存で実装済み。
- **依存・セキュリティリスク**: 新規価値が薄い割に kuromojin を追加するため、依存と辞書の重複が増える。採用理由が弱い。

#### 12. sentence-splitter

- **公式 URL**: https://github.com/textlint-rule/sentence-splitter
- **目的・検出対象**: 日本語・英語テキストを文単位に分割し、文 AST（Sentence / Str / 句読点 / 引用の contexts / 範囲）を返すライブラリ。検出ルールではなく、文単位ルールの基盤。
- **指標**: Stars **138** / 最新 **v5.1.2**（2026-12-22）/ 最終コミット **2026-12-22** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT。商用可。
- **ブラウザ / WASM / WebGPU**: 純 TypeScript。辞書不要。ブラウザ/Worker でそのまま動く。WASM/WebGPU 不要。
- **TypeScript 統合**: `module` / `require` の両方と `.d.ts` を提供。型付き AST。
- **サイズ・速度**: npm unpacked 271,313 bytes（`@textlint/ast-node-types` に依存）。速度は Unknown（文字列走査ベース）。
- **統合工数**: **低〜中**。既存の `src/core/text/segmenter.ts` と `style/sentence-split` の置換・併用比較が必要。
- **既存機能との重複**: **中〜高**。既存の文分割・文長・重複文・文分割候補ルールの基盤と重なる。ただし引用・括弧・略語の扱いが既存より堅牢なら、文境界精度の改善余地がある。
- **依存・セキュリティリスク**: 依存は小さく安全。既存分割器との挙動差で診断位置・件数が変わる回帰リスクが主。

#### 13. kuromojin

- **公式 URL**: https://github.com/textlint/kuromojin
- **目的・検出対象**: textlint ルール向けの日本語形態素解析 API。kuromoji.js 0.1.2 + IPADIC と同じトークンを返し、辞書読み込みを 1 回に共有・キャッシュする。検出ルール自体は持たない。
- **指標**: Stars **125** / 最新 **v3.1.0**（2026-11-21）/ 最終コミット **2026-11-21** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT AND Apache-2.0（kuromoji.js 由来のアナライザを含む）。辞書 `dict/kuromojin.dict`（4,835,848 bytes）は kuromoji.js の IPADIC 由来で **NAIST/ICOT NOTICE** を同梱。商用可だが NOTICE 必須。
- **ブラウザ / WASM / WebGPU**: Node.js とブラウザの両対応を明記。辞書同梱（別途ダウンロード不要）。WASM/WebGPU 不要。
- **TypeScript 統合**: 型定義（`lib/index.d.ts`）同梱。`tokenize()` は Promise、`getTokenizer()` で同期トークナイザも取得可能。
- **サイズ・速度**: npm unpacked 5,099,054 bytes（うち辞書 4.84MB）。同一テキストのキャッシュあり。速度は kuromoji.js ベースで、Lindera/WASM より遅い可能性が高い（未計測）。
- **統合工数**: **低〜中**（textlint ルールが依存するなら追加は容易）。
- **既存機能との重複**: **中**。Lindera + IPADIC が既にあるため、形態素解析器が二重化する。kuromojin 依存の textlint ルールを複数採用する場合のみ正当化される。
- **依存・セキュリティリスク**: 辞書の IPADIC NOTICE、ブラウザバンドル +4.84MB、kuromoji.js 由来コードの Apache-2.0 表示。既存の Lindera パイプラインと結果が完全一致しない可能性。

### B. 他の校正エンジン

#### 14. RedPen

- **公式 URL**: https://github.com/redpen-cc/redpen （https://redpen.cc）
- **目的・検出対象**: 技術文書の校正ツール。Java 実装で、Markdown / Textile / AsciiDoc / Re:VIEW / reStructuredText / LaTeX などに対応。日本語 validator 群（JapaneseStyle、DoubledJoshi、DoubledConjunctiveParticleGa、InvalidExpression、AmbiguousNounConjunction、JapaneseJoyoKanji、Okurigana、KatakanaEndHyphen、LongKanjiChain、CommaNumber、SentenceLength 等）を持つ。CLI と REST サーバーを提供。
- **指標**: Stars **605** / 最終リリース **1.10.4**（2020-01-05）/ 最終コミット **2021-03-14** / 状態: **停滞**（5 年以上更新なし）。
- **ライセンス・商用/再配布**: Apache-2.0。商用可・再配布可（NOTICE 等を保持）。
- **ブラウザ / WASM / WebGPU**: ブラウザ実行不可。Java/JVM の CLI またはサーバーであり、公式 WASM なし。WebGPU なし。
- **TypeScript 統合**: REST API 経由の間接統合のみ。ローカル完結のブラウザアプリには組み込めない。
- **サイズ・速度**: JVM アプリ。サイズ・速度とも Unknown（未計測）。
- **統合工数**: **高**（別プロセス/サーバーが必要）。
- **既存機能との重複**: **中〜高**。日本語 validator の多くは既存ルールと重複。RedPen 固有の「曖昧名詞連接」「表現の壊れ」等に価値はあるが、ブラウザ要件を満たさない。
- **依存・セキュリティリスク**: 古い Java 依存と未更新の REST サーバー。メンテナンス停止リスクが高い。

#### 15. Vale（WASM 含む）

- **公式 URL**: https://github.com/vale-cli/vale （https://vale.sh）
- **目的・検出対象**: マークアップ対応のプロース Linter。Markdown / HTML / プレーンテキスト等を解析し、YAML のカスタムスタイル（存在チェック、置換、出現回数、順序、可読性、スクリプト等）で検査。**日本語向け組み込みルールはなく**、日本語の検出品質は利用者が書くルール次第。
- **指標**: Stars **6,578** / 最新 **v3.33.1**（2026-12-22）/ 最終コミット **2026-12-22** / 状態: 活発。
- **ライセンス・商用/再配布**: MIT（Go 実装）。商用可。ユーザーが取り込むスタイルパッケージ・辞書・文法は別ライセンス。
- **ブラウザ / WASM / WebGPU**: **公式 WASM あり**（v3.26.0 以降）。`vale.wasm` + `wasm_exec.js` を Worker で読み込み、`ValeLint` / `ValeAddFile` / `ValeAddPackage` 等を同期呼び出しする。メモリ内 FS で動作しサーバー不要。ただし Go ローダーとアセット配置のホスト実装が必要。WebGPU なし。
- **TypeScript 統合**: 公式 TypeScript 型はなく、`globalThis` に生える関数を独自型定義でラップする必要がある。`wasm_exec.js` は Node の `fs` があると動かないため、ブラウザ Worker 専用に分離する。
- **サイズ・速度**: リリース資産は `vale_3.33.1_wasm.tar.gz` **12,041,304 bytes**、`vale_3.33.1_wasm_min.tar.gz` **8,398,077 bytes**（いずれも圧縮 tar.gz、展開後サイズは Unknown）。初回 lint 時に辞書を読み込む。CLI は並列 lint をうたうが WASM 実行速度は未計測。
- **統合工数**: **中〜高**。WASM ホスト、メモリ内 FS へのスタイル配置、JSON 出力の既存 Diagnostic への変換、位置オフセットの UTF-16 検証が必要。
- **既存機能との重複**: **低〜中**。既存の Markdown 解析・用語集・空白ルールと一部重なるが、Vale の価値は「ユーザーが YAML でルールを書ける汎用エンジン」にある。既存のルールプロバイダとは別レイヤーになり得る。
- **依存・セキュリティリスク**: リモートの `vale sync` 相当をブラウザで実行せず、スタイル・文法・モデルは同梱/検証済みアセットに限定すべき。WASM サンドボックスは強いが、スタイル内スクリプト機能や ZIP 展開の入力検証は必要。

#### 16. LanguageTool

- **公式 URL**: https://github.com/languagetool-org/languagetool （https://languagetool.org）
- **目的・検出対象**: 25 言語以上のスタイル・文法チェッカー。日本語モジュールは `lucene-gosen`（IPADIC classifier）+ `JapaneseWordTokenizer` 等で、`grammar.xml` に **736 個の `<rule>`**（文法・誤用パターン）を持つ。スペルチェックも提供。
- **指標**: Stars **15,408** / 最新タグ **v6.8**（タグコミット 2026-05-05、GitHub Releases API に latest なし）/ 最終コミット **2026-12-26** / 状態: 活発。
- **ライセンス・商用/再配布**: LGPL-2.1。商用利用可だが LGPL の通知・ソース提供・改変時の条件を満たす必要がある。日本語モジュールは Lucene/IPADIC 等の依存ライセンスも伴う。
- **ブラウザ / WASM / WebGPU**: 公式ブラウザ/WASM ビルドなし。Java サーバーを立てて HTTP API で使うか、LanguageTool の公開 API に送る形になる。後者は「外部 API に送らない」という本プロジェクトの方針に反する。WebGPU なし。
- **TypeScript 統合**: HTTP クライアント経由のみ。ブラウザ内完結は不可。
- **サイズ・速度**: JVM サーバー + Lucene/IPADIC。日本語 `grammar.xml` だけで 261,738 bytes。実行速度・メモリはサーバー構成依存で Unknown。
- **統合工数**: **高**（別サーバー/コンテナ、ライセンス管理、ネットワーク境界の設計）。
- **既存機能との重複**: **中〜高**。文法・誤用チェックは追加価値があるが、既存のクライアント内ルールと重複する部分も多い。
- **依存・セキュリティリスク**: JVM サーバーの運用・公開範囲・LGPL 対応が必要。ローカルサーバーでもブラウザアプリの配布物に含めるには複雑。

### C. 形態素解析・NLP

#### 17. Lindera / lindera-wasm

- **公式 URL**: https://github.com/lindera/lindera
- **目的・検出対象**: Rust の多言語形態素解析ライブラリ。IPADIC / UniDic 等の辞書でトークン化・品詞・活用・読み等を取得。日本語では既存の品詞ベース NLP プロバイダの基盤。検出ルール自体は持たない。
- **指標**: Stars **721** / 最新 **v7.4.3**（2026-12-24）/ 最終コミット **2026-12-26** / 状態: 活発。既存アプリは `lindera-wasm` **7.4.2** を使用。
- **ライセンス・商用/再配布**: 本体 MIT。辞書は別物で、IPADIC は NAIST 条項、UniDic は GPLv2/LGPLv2.1/BSD 等。本プロジェクトは IPADIC をユーザー手動インポートにしており、再配布ライセンスは未承認。
- **ブラウザ / WASM / WebGPU**: **公式 `lindera-wasm` が wasm-pack `web` target でブラウザ・Vite/Webpack 5 対応を明記**。既存アプリで稼働実績あり。OPFS エクスポートも提供。WebGPU 不要。
- **TypeScript 統合**: `types: lindera_wasm.d.ts`（43,465 bytes）と `opfs.d.ts` 付き。既存の `LinderaAdapter` で統合済み。
- **サイズ・速度**: `lindera-wasm` 7.4.3 unpacked 2,413,868 bytes、うち `lindera_wasm_bg.wasm` **2,247,698 bytes**。公式 IPADIC 辞書 v7.4.3 は **10,519,913 bytes**（既存の 7.4.2 と同サイズ）。README の性能公表値は IPADIC で **約 10〜20 MB/s（シングルスレッド、ネイティブ Rust、ハードウェアとラティス再利用に依存）**。WASM での実測は既存ベンチで確認すること。
- **統合工数**: **低**（既存統合済み。7.4.2→7.4.3 の差分検証と辞書形式・NOTICE 確認が中心）。
- **既存機能との重複**: 既存 NLP パイプラインそのもの（Simple PPDB、助詞反復、名詞連鎖、列挙リスト）。
- **依存・セキュリティリスク**: WASM サンドボックスで比較的安全。辞書 ZIP は信頼できない入力になり得るため、既存の SHA ピン・構造検証・CRC 検証を維持し、バージョン更新時はテスト再実行。

#### 18. kuromoji.js

- **公式 URL**: https://github.com/takuyaa/kuromoji.js
- **目的・検出対象**: Kuromoji の純 JavaScript 移植。IPADIC で形態素解析し、品詞・活用型・基本形・読み・発音を返す。ブラウザでは `build/kuromoji.js` + gzip 辞書ファイル群を読み込む。
- **指標**: Stars **1,013** / GitHub リリースなし（npm **0.1.2**、2018-03-19 公開）/ 最終コミット **2018-11-24** / 状態: **停滞**（8 年近く更新なし）。
- **ライセンス・商用/再配布**: Apache-2.0（コード）。同梱 IPADIC は NAIST/ICOT NOTICE 対象。商用可だが NOTICE 必須。
- **ブラウザ / WASM / WebGPU**: 純 JS でブラウザ対応。`build/kuromoji.js` は 307,967 bytes、`dict/*.dat.gz` 合計約 17.0MiB。WASM/WebGPU 不要。
- **TypeScript 統合**: 型定義は本体になし。`@types/kuromoji` 0.1.3 が存在。現在は `kuromojin` 経由で使う方が実用的。
- **サイズ・速度**: npm `kuromoji` unpacked **41,263,301 bytes**。辞書 gzip 合計 17,791,956 bytes。速度は Unknown（kuromojin より旧式で、Lindera より遅い可能性）。
- **統合工数**: **低〜中**（既存のブラウザ JS だが、新規採用する理由は薄い）。
- **既存機能との重複**: **高**。Lindera + IPADIC と役割が重複し、トークン仕様も完全一致しない。
- **依存・セキュリティリスク**: 2018 年以降未更新。`async` / `doublearray` / `zlibjs` など古い依存。新規採用は避け、kuromojin の内部依存としてのみ間接利用するのが妥当。

#### 19. MeCab

- **公式 URL**: https://github.com/taku910/mecab （https://taku910.github.io/mecab/）
- **目的・検出対象**: C++ の高速な形態素解析エンジン。IPADIC / UniDic / JumanDic 等を差し替えて使う。検出ルールは持たず、解析エンジンのみ。
- **指標**: Stars **1,120** / 公式最新リリース **0.996**（2013-02-18）/ リポジトリ最終コミット **2025-02-22**（主にサイト更新）/ 状態: 安定・低調。
- **ライセンス・商用/再配布**: MeCab 本体は **GPL / LGPL / BSD のトリプルライセンス**（README 明記）。BSD を選べば再配布しやすい。辞書は別ライセンス（IPADIC は NAIST 条項、UniDic は別途）。
- **ブラウザ / WASM / WebGPU**: 公式 WASM なし。ネイティブ C++ を Python/Ruby/Java 等のバインディングから使う。ブラウザで使うにはサーバー/サイドカーが必要。
- **TypeScript 統合**: 直接統合不可。HTTP/CLI 経由なら可能。
- **サイズ・速度**: ネイティブでは高速だが、辞書サイズとビルド環境に依存。速度は辞書・ハードウェア依存で Unknown（公表値は「ChaSen, Juman, KAKASI より平均的に高速」と公式サイト）。
- **統合工数**: **高**（ネイティブプロセス/サーバーが必要）。
- **既存機能との重複**: **高**。Lindera が Rust 実装の代替になっており、既存ブラウザ構成では Lindera で十分。
- **依存・セキュリティリスク**: C++ ネイティブコードのメモリ安全性・ビルド・配布が課題。ブラウザから直接実行しない。

#### 20. UniDic

- **公式 URL**: https://unidic.ninjal.ac.jp/ （国立国語研究所）
- **目的・検出対象**: 短単位・長単位の形態論情報（品詞、活用型、活用形、語彙素、読み、発音、アクセント等）を持つ日本語解析用辞書。MeCab 互換エンジンで使う。単独では動かない。
- **指標**: GitHub リポジトリなし（Stars N/A）。公式サイトの最新現代語辞書は **`unidic-cwj-v202612`**（2026-12 公開メタデータ、`unidic-cwj-v202612.zip` **67,220,292 bytes**、full **434,879,304 bytes**）/ 状態: 活発（国立国語研究所が継続更新）。
- **ライセンス・商用/再配布**: **現代書き言葉・現代話し言葉 UniDic は GPLv2 / LGPLv2.1 / BSD 3-clause のトリプルライセンス**。BSD 等を選択すれば商用可。**歴史・方言系は CC BY-NC-SA 4.0**（非商用・表示・継承。商用は NINJAL へ事前相談）。研究成果公表時は利用明記が必要。
- **ブラウザ / WASM / WebGPU**: 辞書データのみでブラウザエンジンなし。MeCab 互換エンジン（ネイティブ）が必要。WASM 公式なし。
- **TypeScript 統合**: 辞書データを直接 TS から使う想定なし。Lindera 等で UniDic を読む場合は別途変換・対応確認が必要。
- **サイズ・速度**: 現代語辞書が 67MB（zip）〜435MB（full zip）。実行時メモリはさらに大きい。ブラウザには不向き。
- **統合工数**: **高**。
- **既存機能との重複**: **中**。Lindera の IPADIC より詳細な素性（アクセント等）を持つが、既存ルールが使う品詞粒度・語彙素仕様と差があり、単純差し替えは不可。
- **依存・セキュリティリスク**: 大容量辞書とライセンス条項の管理。歴史・方言辞書を誤って商用利用しない注意が必要。

#### 21. Sudachi.rs / SudachiPy

- **公式 URL**: https://github.com/WorksApplications/sudachi.rs （辞書: https://github.com/WorksApplications/SudachiDict）
- **目的・検出対象**: Rust 実装の日本語形態素解析器（Sudachi 後継）と Python 版 SudachiPy。A/B/C の分割単位、正規化、品詞、プラグインを提供。検出ルールはなし。
- **指標**: Stars **501**（sudachi.rs）/ **325**（SudachiDict）/ 最新 **v0.7.0**（2026-09-24）/ 最終コミット **2026-10-02**（SudachiDict は v20261015、2026-10-15）/ 状態: 活発だが README に **「v0.7.* は不安定でパッチ間でも破壊的変更あり得る。正確にバージョン固定せよ」** の警告。
- **ライセンス・商用/再配布**: sudachi.rs は Apache-2.0。SudachiDict も Apache-2.0 だが、UniDic と NEologd の一部を含み、それぞれの NOTICE を保持する必要がある。商用可。
- **ブラウザ / WASM / WebGPU**: 公式 WASM/ブラウザパッケージなし。非公式 npm `sudachi` 0.1.5（`hata6502/sudachi-wasm`, Apache-2.0）は unpacked **164,360,186 bytes** で、採用実績は限定的。公式に依存するのはリスクが高い。WebGPU なし。
- **TypeScript 統合**: 公式 TS なし。Python/Rust をサーバー/CLI で使うか、非公式 WASM を検証する必要がある。
- **サイズ・速度**: 辞書 v20261015 のリリース資産は small **42,483,462 bytes**、core **76,937,904 bytes**、full **137,444,817 bytes**（zip）。SudachiPy wheel は 1.6〜3.1MB 程度だが辞書は別。速度はネイティブ Rust で高速だが Unknown。
- **統合工数**: **高**。
- **既存機能との重複**: **中**。Lindera と役割が重複。分割単位の切替・正規化は魅力だが、既存ルールのトークン前提を作り直す必要がある。
- **依存・セキュリティリスク**: 不安定な 0.7 系、巨大辞書、非公式 WASM の品質・更新リスク。現時点では見送り。

#### 22. GiNZA

- **公式 URL**: https://github.com/megagonlabs/ginza
- **目的・検出対象**: spaCy ベースの日本語 NLP ライブラリ。トークン化、品詞、NER、依存構造解析、文節認識等。ルールベース校正機能は持たない。
- **指標**: Stars **889** / 最新 **v5.3.1**（2026-11-12）/ 最終コミット **2026-11-13** / 状態: 活発。
- **ライセンス・商用/再配布**: コード MIT。PyPI の `ja-ginza` 5.3.0 モデルも MIT License 表示。ただし SudachiDict（Apache-2.0 + NOTICE）や spaCy 依存を持つ。
- **ブラウザ / WASM / WebGPU**: Python + spaCy 前提でブラウザ不可。Apple Silicon の MPS / NVIDIA CUDA の GPU 加速はあるが WebGPU ではない。
- **TypeScript 統合**: なし。サーバー API 化しても既存のブラウザ完結方針から外れる。
- **サイズ・速度**: `ja_ginza` 5.3.0 wheel **59,112,915 bytes**。Transformer モデル（`ja_ginza_electra` 等）は **16GB 以上のメモリ**が必要と README に明記。標準モデルでも spaCy + モデルで重い。
- **統合工数**: **高**。
- **既存機能との重複**: **中**。Lindera のトークン化の上位互換になり得るが、既存の診断ルールに直接使うには構文解析結果をルール化する追加開発が必要。
- **依存・セキュリティリスク**: Python エコシステム、モデル配布、spaCy/Transformer の依存が大きい。ローカルサーバーを許容する場合の将来候補。

#### 23. KWJA

- **公式 URL**: https://github.com/ku-nlp/kwja
- **目的・検出対象**: 基盤モデルベースの統合日本語解析器。誤字補正、文分割、単語分割、正規化、形態素解析、NER、依存構造解析、述語項構造、橋渡し照応・共参照、談話関係までを一括で解析。出力は KNP 形式。
- **指標**: Stars **152** / 最新 **v2.6.0**（2026-10-25）/ 最終コミット **2026-10-25** / 状態: 活発。
- **ライセンス・商用/再配布**: コード MIT。モデルは別。チェックポイントは Hugging Face `ku-nlp/kwja-checkpoints` から実行時ダウンロードし、ベースモデルには CC-BY-SA-4.0 のもの（`ku-nlp/deberta-v2-base-japanese-char-wwm`、`ku-nlp/deberta-v2-base-japanese`、`retrieva-jp/t5-base-long`）と Apache-2.0 のもの（`nlp-waseda/roberta-base-japanese`）がある。**チェックポイントリポジトリ自体のライセンスタグは未確認（Unknown）**で、商用・再配布時は要確認。
- **ブラウザ / WASM / WebGPU**: Python 3.11〜3.14 + PyTorch + Transformers。ブラウザ不可。CUDA/MPS はあるが WebGPU ではない。
- **TypeScript 統合**: なし。
- **サイズ・速度**: wheel 21,749,908 bytes + torch/transformers + HF から typo/char/seq2seq/word の 4 チェックポイント（tiny/base/large）。モデル合計サイズは未取得（Unknown）。CPU でも動くが重い。
- **統合工数**: **高**。
- **既存機能との重複**: **中〜高**。誤字補正・文分割・単語分割は既存・textlint と重複するが、述語項構造・共参照・談話関係は既存にない高度な価値。
- **依存・セキュリティリスク**: Python/PyTorch、HF からのモデル取得、pickle/checkpoint 読み込みのサプライチェーンリスク。ブラウザ外の別サービスとしても、モデルライセンスと配布方式の整理が先。

#### 24. KNP

- **公式 URL**: https://github.com/ku-nlp/knp
- **目的・検出対象**: 日本語構文・格・照応解析システム。JUMAN または Juman++ の形態素列を入力に、文節・基本句間の係り受け、格関係、照応関係を出力。Web から構築した大規模格フレームを使用。
- **指標**: Stars **35** / 正式な最新リリースなし（GitHub タグは古いものが中心）/ 最終コミット **2023-11-01** / 状態: **停滞**。
- **ライセンス・商用/再配布**: `COPYING` は京都大学の BSD 3 条項相当（名称使用制限あり）。ただしリポジトリ内に CRF++ と JUMAN の同梱物があり、それぞれの COPYING が別途適用。**KNP 辞書（2.6GB）のライセンスは README に明記なし（Unknown）**。
- **ブラウザ / WASM / WebGPU**: ネイティブ C++。ビルドに zlib 等、実行に JUMAN/Juman++ と 2.6GB の辞書が必要。Docker イメージ（`kunlp/jumanpp-knp`）は Linux amd64 前提。ブラウザ不可。
- **TypeScript 統合**: なし（Python の pyknp / rhoknp 等）。
- **サイズ・速度**: KNP 辞書だけで **2.6GB**（README 記載）。ネイティブ実行は高速だが、ブラウザには非現実的。
- **統合工数**: **高**。
- **既存機能との重複**: **低**（高度な構文・格・照応は既存にない）だが、実行環境とライセンスの壁が大きい。
- **依存・セキュリティリスク**: 古い C++、同梱コンポーネントのライセンス混在、辞書の出所・再配布条件未確認。

#### 25. Juman++

- **公式 URL**: https://github.com/ku-nlp/jumanpp
- **目的・検出対象**: RNN 言語モデルを利用した形態素解析器（JUMAN 後継）。品詞・活用・基本形等を出力。単体では検出ルールなし。
- **指標**: Stars **414** / 最新 **v2.0.0-rc4**（2023-10-03、プレリリース）/ 最終コミット **2026-10-13** / 状態: 低〜中（メンテナンス継続だが安定版は長く出ていない）。
- **ライセンス・商用/再配布**: コードは Apache-2.0。**配布パッケージに含まれる学習済みモデル・JUMAN 辞書のライセンスは README 上明記なし（Unknown）**。別途確認が必要。
- **ブラウザ / WASM / WebGPU**: ネイティブ C++（Linux/macOS/Windows）。公式 WASM なし。ブラウザ不可。
- **TypeScript 統合**: なし。
- **サイズ・速度**: リリースアーカイブ `jumanpp-2.0.0-rc4.tar.xz` は **316,013,996 bytes**（約 300MB、モデル込み）。ビルドに CMake、protobuf 等。速度はネイティブ前提で Unknown。
- **統合工数**: **高**。
- **既存機能との重複**: **高**（形態素解析は Lindera で実施済み）。
- **依存・セキュリティリスク**: 巨大配布物、モデルライセンス不明、C++ ネイティブ依存。

#### 26. Stanza

- **公式 URL**: https://github.com/stanfordnlp/stanza
- **目的・検出対象**: Stanford NLP の Python ライブラリ。60 以上の言語でトークン化、文分割、品詞、形態素、NER、依存構造解析等を提供。日本語は `ja_gsd` など。
- **指標**: Stars **7,959** / 最新 **v1.15.1**（2026-11-14）/ 最終コミット **2026-11-14** / 状態: 活発。
- **ライセンス・商用/再配布**: コード Apache-2.0。**日本語既定モデル `ja_gsd` の元データ UD_Japanese-GSD は CC BY-SA 4.0**（`LICENSE.txt` 確認済み）。モデル再配布時は表示・継承条件に注意。他の日本語パッケージ（combined 等）は由来するコーパスごとに要確認。
- **ブラウザ / WASM / WebGPU**: Python + PyTorch 前提。公式 WASM/ブラウザなし。WebGPU なし。
- **TypeScript 統合**: なし。
- **サイズ・速度**: wheel 2,182,105 bytes だが PyTorch とモデルファイル群が別途必要。モデルサイズ・速度は構成依存で Unknown。
- **統合工数**: **高**。
- **既存機能との重複**: **中**。トークン化・品詞は Lindera と重複。依存構造・NER は追加価値があるが、ルール化まで遠い。
- **依存・セキュリティリスク**: Python/PyTorch/モデル配布の重さ。モデルライセンスの確認コスト。

#### 27. Nagisa

- **公式 URL**: https://github.com/taishi-i/nagisa
- **目的・検出対象**: RNN ベースの日本語トークナイザ・品詞タガー。単語分割、品詞付与、ユーザー辞書、ストップワード、固有表現抽出（学習可能）を提供。検出ルールはなし。
- **指標**: Stars **426** / 最新 **0.3.2**（2026-11-14）/ 最終コミット **2026-11-14** / 状態: 活発。
- **ライセンス・商用/再配布**: コード・PyPI パッケージは MIT（`pyproject.toml` / GitHub）。同梱モデルの学習データ由来ライセンスは README 上に別途記載なし（Unknown）。
- **ブラウザ / WASM / WebGPU**: Python + DyNet。公式 WASM/ブラウザなし。WebGPU なし。
- **TypeScript 統合**: なし。
- **サイズ・速度**: wheel は約 21.6MB（macOS arm64 21,614,488 bytes 等）。DyNet 依存。速度は Unknown（RNN ベースで CPU では重めと推定）。
- **統合工数**: **高**。
- **既存機能との重複**: **高**（Lindera とトークン化・品詞が重複）。
- **依存・セキュリティリスク**: Python + DyNet のビルド・配布リスク。ブラウザ不可。

#### 28. Janome

- **公式 URL**: https://github.com/mocobeta/janome
- **目的・検出対象**: 純 Python の日本語形態素解析エンジン。MeCab-IPADIC 相当の辞書でトークン化・品詞付与。ユーザー辞書、簡易な固有表現抽出等。検出ルールはなし。
- **指標**: Stars **924** / 最新 **0.5.3**（2026-12-13）/ 最終コミット **2026-12-26** / 状態: 活発。
- **ライセンス・商用/再配布**: Apache-2.0（コード）。MeCab-IPADIC 2.7.0-20070801 を同梱し、NAIST/ICOT NOTICE を `NOTICE.txt` に収録。商用可だが NOTICE 必須。
- **ブラウザ / WASM / WebGPU**: 純 Python のため言語移植なしではブラウザ不可。公式 JS/WASM なし。
- **TypeScript 統合**: なし。
- **サイズ・速度**: wheel **19,651,135 bytes**。README に「辞書構築に約 500MB のメモリを消費」と明記。純 Python のため処理速度も限定的（未計測）。
- **統合工数**: **高**。
- **既存機能との重複**: **高**（形態素解析は Lindera で実施済み）。
- **依存・セキュリティリスク**: Python プロセスが必要。ブラウザ完結方針に合わない。

#### 29. Vaporetto

- **公式 URL**: https://github.com/daac-tools/vaporetto
- **目的・検出対象**: 高速な pointwise prediction ベースのトークナイザ（Rust）。単語分割が主目的で、モデルによっては品詞も付与。WASM デモと Python ラッパーあり。検出ルールはなし。
- **指標**: Stars **303** / 最新 **v0.7.0**（2026-10-24）/ 最終コミット **2026-11-03** / 状態: 活発。
- **ライセンス・商用/再配布**: コードは **Apache-2.0 OR MIT** のデュアル。配布モデルは別条件で、モデルリポジトリ `daac-tools/vaporetto-models` も Apache-2.0 OR MIT だが、README に「各モデルアーカイブにライセンス条項が含まれる」。学習元に BCCWJ / UniDic を使うモデルがあり、モデルごとの確認が必要。
- **ブラウザ / WASM / WebGPU**: `examples/wasm` に WASM デモと Worker 実装のサンプルがあり、ブラウザ実行の道はある。ただし公式 npm パッケージではなく、モデルは旧形式（v0.6 以前）を変換する手順が必要。WebGPU なし。
- **TypeScript 統合**: Rust/WASM の自前ビルド + JS ラッパーが必要。公式 TS 型なし。
- **サイズ・速度**: 配布モデル `bccwj-suw+unidic_pos+pron.tar.xz`（v0.5.0）は **6,033,172 bytes**。速度特化をうたうが、WASM 速度は Unknown。
- **統合工数**: **高**（WASM ビルド、モデル変換、ライセンス確認）。
- **既存機能との重複**: **高**（Lindera とトークン化が重複）。
- **依存・セキュリティリスク**: 自前ビルドとモデル変換のサプライチェーン。既存 Lindera が性能ボトルネックになった場合の代替候補。

---

## 4. 比較表（重み付きスコア）

**重み**: 品質 25 / ブラウザ 20 / 統合 15 / 性能 15 / ライセンス 10 / 保守 10 / セキュリティ 5。各項目は 1〜5 の分析者評価で、重み付き合計は `Σ(評価/5 × 重み)`（100 点満点）。評価は上記の一次情報と本プロジェクトの制約に基づく。スコアは意思決定の補助であり、重複や移行リスクは別途判断する。

| No. | 候補 | 品質 | ブラウザ | 統合 | 性能 | ライセンス | 保守 | セキュリティ | 合計 | 判断 |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | textlint / @textlint/kernel | 4 | 5 | 5 | 4 | 5 | 5 | 4 | **91** | 採用（維持、16.2.1 は PoC） |
| 12 | sentence-splitter | 4 | 5 | 4 | 5 | 5 | 5 | 4 | **91** | PoC（既存文分割と比較） |
| 17 | Lindera / lindera-wasm | 4 | 5 | 5 | 4 | 4 | 5 | 4 | **89** | 採用（維持） |
| 10 | @textlint-ja/preset-ai-writing | 3 | 5 | 4 | 5 | 5 | 5 | 4 | **86** | 条件付き採用（任意プロファイル） |
| 4 | preset-ja-spacing | 3 | 4 | 4 | 5 | 5 | 5 | 4 | **82** | 条件付き採用（未実装分） |
| 3 | preset-JTF-style | 4 | 4 | 3 | 4 | 5 | 5 | 4 | **81** | 条件付き採用（個別ルール） |
| 13 | kuromojin | 4 | 5 | 4 | 3 | 3 | 5 | 4 | **81** | 条件付き採用 |
| 7 | ja-no-abusage | 4 | 4 | 4 | 4 | 4 | 5 | 3 | **81** | 条件付き採用（PoC 後） |
| 8 | textlint-rule-prh | 4 | 3 | 3 | 4 | 5 | 5 | 3 | **76** | PoC |
| 9 | prh | 4 | 3 | 3 | 4 | 5 | 5 | 3 | **76** | PoC（ブラウザシム） |
| 6 | ja-no-redundant-expression | 3 | 4 | 4 | 4 | 4 | 5 | 3 | **76** | 条件付き採用（重複除外） |
| 2 | preset-ja-technical-writing | 4 | 4 | 3 | 3 | 4 | 5 | 3 | **75** | 条件付き採用（個別ルール） |
| 11 | preset-japanese | 3 | 4 | 3 | 4 | 4 | 5 | 3 | **73** | 不採用（重複） |
| 15 | Vale（WASM） | 2 | 5 | 3 | 3 | 5 | 5 | 3 | **71** | PoC |
| 18 | kuromoji.js | 3 | 5 | 4 | 3 | 3 | 1 | 2 | **66** | 不採用（後継へ集約） |
| 29 | Vaporetto | 3 | 3 | 2 | 5 | 3 | 4 | 3 | **65** | PoC（速度課題時のみ） |
| 21 | Sudachi.rs / SudachiPy | 4 | 2 | 2 | 3 | 4 | 4 | 3 | **62** | 不採用（現時点） |
| 5 | preset-ja-engineering-paper | 3 | 3 | 2 | 2 | 4 | 4 | 3 | **58** | 不採用（ニッチ・重量） |
| 22 | GiNZA | 5 | 1 | 1 | 1 | 4 | 5 | 3 | **56** | 不採用（ブラウザ外） |
| 19 | MeCab | 4 | 1 | 2 | 4 | 3 | 2 | 2 | **54** | 不採用（ブラウザ外） |
| 23 | KWJA | 5 | 1 | 1 | 1 | 2 | 5 | 2 | **51** | 不採用（ブラウザ外） |
| 20 | UniDic | 4 | 1 | 2 | 1 | 2 | 5 | 3 | **50** | 不採用（ブラウザ外） |
| 26 | Stanza | 4 | 1 | 1 | 1 | 3 | 5 | 3 | **49** | 不採用（ブラウザ外） |
| 16 | LanguageTool | 4 | 1 | 1 | 1 | 2 | 5 | 3 | **47** | 不採用 |
| 14 | RedPen | 4 | 1 | 1 | 2 | 4 | 1 | 3 | **46** | 不採用 |
| 27 | Nagisa | 3 | 1 | 1 | 2 | 3 | 4 | 2 | **44** | 不採用（ブラウザ外） |
| 25 | Juman++ | 4 | 1 | 1 | 1 | 2 | 3 | 2 | **42** | 不採用 |
| 28 | Janome | 3 | 1 | 1 | 1 | 3 | 4 | 3 | **42** | 不採用（ブラウザ外） |
| 24 | KNP | 4 | 1 | 1 | 1 | 2 | 1 | 2 | **38** | 不採用 |

---

## 5. 判断の理由（重み別）

### 5.1 採用（維持）

- **textlint / @textlint/kernel（91）**: 既存アダプタがあり、ブラウザ Worker 上で動く実績がある。ルール追加の共通基盤として最も統合コストが低い。最新 16.2.1 への更新は、既存 15.8.0 との差分・ブラウザバンドル・CJS interop を PoC で確認してから。
- **Lindera / lindera-wasm（89）**: すでに NLP パイプラインの中核。2.25MB の WASM + 10.5MB の IPADIC でブラウザ完結し、TypeScript 型も十分。新規に別トークナイザを増やさず、ここに投資を集中するのが合理的。IPADIC の再配布ライセンス確認と 7.4.2→7.4.3 の検証は継続課題。

### 5.2 条件付き採用

- **@textlint-ja/preset-ai-writing（86）**: 依存が小さく regex のみでブラウザ適合は最高クラス。ただし「AI っぽさ」は主観的で誤検知が出やすいので、**任意プロファイル・既定 OFF** とし、既存の評価コーパスで false positive を確認してから。スコープ付きパッケージ名を使うこと。
- **preset-ja-spacing（82）**: 既存の空白・括弧ルールと重なるため、**未実装の「インラインコード/リンク/強調前後」「感嘆符・疑問符後の全角スペース」「カタカナ語間の中黒」等のみ**を個別ルールとして採用候補にする。
- **preset-JTF-style（81）**: 37 ルールを一括導入せず、既存にない記号・見出し・番号表記ルールだけを cherry-pick。JTF は翻訳向けスタイルガイドなので、技術文書プリセットとの競合を明示的にオプションで切る。
- **ja-no-abusage（81）**: 既存にない「誤用」検出として最も追加価値が高い。kuromojin の辞書同梱によりブラウザ実行可能になったため、PoC で精度・誤検知・バンドル増を確認し、通過すれば条件付き採用。IPADIC NOTICE の管理が必要。
- **ja-no-redundant-expression（76）**: 既存の冗長表現・名詞化表現・同義反復と重複するため、**重複しないパターンだけ**を採用。ルール ID の衝突や二重診断を避ける。
- **preset-ja-technical-writing（75）**: 23 ルールのうち、既存にない「助詞連続」「同一語連続」「不自然なアルファベット」「括弧の不一致」「感嘆符/疑問符」等に絞って個別採用する。プリセット一括は依存・重複の両面で不適。
- **kuromojin（81）**: textlint の形態素系ルール（ja-no-abusage 等）を採る場合のみ必要。Lindera と二重化するので、単独では採用しない。

### 5.3 PoC

- **sentence-splitter（91）**: スコアは高いが、既存の `segmenter.ts` / `style/sentence-split` を置き換えるには文境界の回帰影響が大きい。既存コーパスで分割精度・診断件数・位置を比較し、明確な優位がなければ導入しない。
- **prh / textlint-rule-prh（76）**: ユーザー定義 YAML ルールの表現力は魅力だが、Node の `fs/path/os` 依存をブラウザ向けにどう解消するかが焦点。`prh.fromYAML` 直接利用か、バンドル時のシムで PoC。YAML の入力制限（サイズ、正規表現、置換の安全境界）をセットで設計する。
- **Vale WASM（71）**: 公式 WASM は魅力的だが、日本語ルールがなく、意味のある価値を出すにはスタイル作成が必要。既存の用語集・Markdown ルールと重複するため、まず「ユーザー YAML ルールパックの実行基盤」としての PoC を小規模に。`vale sync` をブラウザで行わず、検証済みアセットのみ使う。
- **Vaporetto（65）**: Lindera の WASM 性能がボトルネックになった場合の代替。WASM ビルド・モデル変換・モデルライセンス確認のコストが高いので、性能要件が顕在化するまで着手しない。

### 5.4 不採用

- **preset-japanese（73）**: 12 ルールの大半が既存または技術文書プリセットと重複し、kuromojin を追加する理由がない。
- **preset-ja-engineering-paper（58）**: 29.7MB の同義語辞書依存と学術論文向けのニッチさが釣り合わない。
- **kuromoji.js（66）**: 2018 年から未更新で、Lindera に対する明確な優位がない。kuromojin の内部依存としてのみ残す。
- **RedPen（46）**: 日本語 validator は有用だが、Java/JVM・サーバー前提で最終更新 2021 年。ブラウザ完結の方針に合わない。
- **LanguageTool（47）**: 日本語 736 ルールは魅力だが、Java サーバーまたは外部 API が必要。LGPL と依存も重く、現行アーキテクチャでは不採用。将来サーバー併用が許容される場合の再検討候補。
- **MeCab / UniDic / Sudachi.rs / GiNZA / KWJA / KNP / Juman++ / Stanza / Nagisa / Janome**: 品質・機能は高いが、Python/Java/C++ の実行環境、巨大な辞書・モデル、GPU 前提、ライセンス未確認項目のいずれかがあり、**ブラウザ内蔵のランタイムとしては不採用**。KWJA・GiNZA・LanguageTool は、将来デスクトップ/ローカルサーバー型の高度解析オプションを検討する際の候補として記録する。

---

## 6. 次にやるべき実践ステップ（上位 5 件）

1. **Lindera / IPADIC のバージョン・ライセンス・性能ゲートを確定する**
   - `lindera-wasm` 7.4.2 → 7.4.3 の差分、IPADIC 7.4.3 ZIP（10,519,913 bytes）の互換性、既存の SHA ピン・ZIP 検証・format_version 3 条件を再確認。
   - IPADIC の再配布条件と NOTICE を法務確認し、辞書は引き続きユーザー手動インポートを維持するか判断。
   - Worker 上で既存ベンチ（`bun run bench:analysis` / ブラウザ Worker ベンチ）を使い、WASM のスループット・メモリ・初回ロードを記録。

2. **textlint ルール追加ハーネスを作り、第1候補 `ja-no-abusage` と未実装 spacing ルールを PoC する**
   - 既存アダプタにルール登録・マニフェスト・オプション・重複 ID 除外を追加。kuromojin 3.1.0 を Worker 内で動かし、同梱辞書 4.84MB のバンドル増を計測。
   - 受入条件: UTF-16 サロゲート境界を含む既存位置テストが全通過、既存ルールとの二重診断ゼロ、評価コーパスで precision/recall が悪化しない、バンドル増が予算内、kuromojin/IPADIC の NOTICE を同梱。

3. **`sentence-splitter` 5.1.2 を既存文分割と比較する PoC**
   - 既存の `src/core/text/segmenter.ts` と `style/sentence-split` のテスト・コーパスを使い、文境界、引用内の句点、括弧・略語、診断件数、位置の差分を測る。
   - `sentence-splitter` が明確に優位でなければ採用しない（置換コストに見合う品質向上の証拠を要求）。

4. **ブラウザ内 YAML ルールパックの PoC（prh 優先、Vale WASM は第2候補）**
   - `prh` の `fromYAML` / `ruleContents` を使い、Node の `fs/path/os` を回避するブラウザ用ラッパーを試作。ルールサイズ上限、正規表現長・ステップ上限、置換は Suggestion のみ（Safe Fix 禁止）を設計。
   - 通過したら、既存 `terminology` / `ng-word` との統合または置換方針を決める。Vale WASM は `ValeLint` の JSON を既存 Diagnostic に変換する小プロトタイプで比較し、工数対効果が悪ければ見送る。

5. **`@textlint-ja/preset-ai-writing` を任意プロファイルで評価し、非ブラウザ候補の判断を記録する**
   - 既存の評価コーパス（Phase 3B の回帰コーパス等）に AI っぽい文章の陽性/陰性ケースを追加し、false positive とユーザー価値を測る。問題が少なければ「任意プロファイル・既定 OFF」で追加。
   - 併せて、本調査で不採用とした Python/Java/C++ 解析器（GiNZA / KWJA / LanguageTool 等）は、ローカルサーバー型の将来オプションとして課題・ライセンス・必要メモリを Decision Record に残し、ブラウザ内蔵ルールへの混入を防ぐ。
