# 日本語辞書・言い換え・意味/推論モデル・評価データセット調査

- **調査日 / 全エントリのアクセス日**: 2026-12-26
- **対象リポジトリ**: `/Users/lamy210/dev/github/japanese_text`（調査時点 HEAD: `026dea1`）
- **目的**: 日本語の辞書・語彙難易度・言い換え・簡易化・意味類似/NLI・文法誤り訂正・読みやすさ・学習者/共参照/談話コーパスと、ブラウザ推論ランタイム（Transformers.js / ONNX Runtime Web）を一次情報で棚卸しし、既存のローカル完結・LLM 不使用方針に沿って採用可否を判断する。
- **関連内部資料**: `docs/research/paraphrase-refactoring.md`（言い換え設計。ライセンス未確認項目の一部を本調査で確認）、`docs/vision/schneewrite-roadmap.md`、`README.md`

> 🧠 **From Hindsight memory (Component map)** — 既存の Lindera/IPADIC、Simple PPDB の遅延ロード、NLP diagnostic 統合、MetricsDashboard の構成把握に利用（コード・README でも確認済み）。

## 0. 結論サマリ

- **即時採用を継続**: Simple PPDB: Japanese（既存実装）。ただし語彙単体置換の限界は変わらず、文脈・否定・専門語の保護評価は別途必要。
- **最有力の追加候補（Conditional / PoC）**: Sudachi 同義語辞書（Apache-2.0、3.13MB、類義語グループ）、日本語 WordNet 2.1（permissive、対義語関係あり）、機能表現辞書「つつじ」（CC BY-SA 4.0、1.2MB、16,801 表層形）。いずれも**静的データ・軽量・ブラウザ内で扱える**が、文脈無関係な置換をそのまま自動適用してはならない。
- **評価専用として有用**: SNOW T15/T23（人手的平易化 50,000 文 + 34,300 文）、JGLUE（JNLI/JSTS 等）、JSICK、UD Japanese-GSD。**本番バンドルせず、オフライン評価ハーネスに限定**すれば費用対効果が高い。
- **製品実行時には不採用（Reject）**: JEV（研究・教育限定、二次配布不可）、BCCWJ（契約・再配布不可）、I-JAS（申請・商業利用不可）、jReadability / リーディング・チュウ太（研究教育限定・Web サービス・入力再利用）、KWDLC / TEC-JL（ライセンス不明）、AdParaphrase v2.0（非商用・広告ドメイン）、CyberAgent NLI 大型モデル（2.24GB・アーカイブ済み）、gector-ja（外部 Google Drive 重み・ブラウザ非対応）、T5 SNOW 簡易化モデル（ブラウザ実行時生成は過大・意味改変リスク）。
- **ML ランタイム**: Transformers.js と ONNX Runtime Web はライセンス・保守とも良好だが、**採用すべきモデルが先に決まるまで導入しない**。導入する場合もモデルは自己ホスト・ハッシュ固定・Worker 実行を前提とする。

## 1. 評価方法

### 1.1 重み付きスコア

各項目を 1–5 点（5 が最良）で評価し、次式で総合スコアを算出した。

```text
総合 = 0.25 * Quality（品質・有用性）
     + 0.20 * Browser（ブラウザ/WASM/WebGPU 適性）
     + 0.15 * Integration（既存実装への統合しやすさ）
     + 0.15 * Perf（サイズ・メモリ・速度の見込み）
     + 0.10 * License（商用・再配布・表示義務の扱いやすさ）
     + 0.10 * Maintenance（更新・保守・リリース状況）
     + 0.05 * Security（供給網・静的データの検証しやすさ）
```

- スコアは **「ブラウザ内で製品機能として使う場合」** の適合度である。評価専用データセットは Browser / Perf が低く出るため、スコアだけで切断せず「役割」列（Runtime / Eval-only）を併記した。
- **Quality** は目的適合性・既存機能との重複を考慮した。既存 Simple PPDB の継続利用は Integration を高く評価している。
- **Perf / メモリ・実測速度** は、この調査で実ベンチマークを実施していないものはすべて **Unknown** とした。モデルサイズは配布ファイルサイズの実測値、または公式カードの記載値である。
- **ライセンス** は公式 LICENSE / 利用規約の記載を優先した。法的助言ではないため、商用・再配布の最終判断は法務確認を要する。

### 1.2 推奨区分

- **Adopt**: 現行採用を維持、または条件なしで採用可。
- **Conditional**: ライセンス表記・対象用途・評価専用などの条件を満たせば採用可。
- **PoC**: 統合前に小規模検証（精度・サイズ・速度・誤検知）が必要。
- **Reject**: 現行方針（ブラウザ完結・非送信・保守的 suggestion）では採用しない。

---

## 2. 辞書・語彙資源

### A-01. Simple PPDB: Japanese

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/tmu-nlp/simple-jppdb>（論文: <https://www.anlp.jp/proceedings/annual_meeting/2017/pdf_dir/P8-5.pdf>） |
| Purpose | 日本語テキスト平易化向けの単語難易度辞書（約57万語）と言い換え辞書（約34万語対）。PPDB:Japanese を JEV の語彙で絞り込み、難解語→平易語の候補と確率を提供。 |
| License | **CC BY-SA**（README は CC Attribution-Share-Alike。リポジトリ内 JSON は `CC BY-SA 3.0` と明記）。商用可・帰属表示・同一条件での共有が必要。難易度情報は JEV 利用規約に従う必要があり、現行バンドル JSON は難易度を含まない。 |
| Browser / WASM / WebGPU | 静的 JSON を動的 import。ブラウザ完結可能。WASM/WebGPU 不要。 |
| Download size | 上流 TSV: `simple-ppdb-japanese.tsv` 9,407,291 bytes、`word-level-japanese.tsv` 9,722,652 bytes。現行バンドル `src/assets/simple-ppdb.json` は **588,420 bytes（約575KiB、10,000 source、prob ≥ 0.3、最大3 target）**。 |
| Memory / speed | **Unknown**（未計測）。現行は遅延ロードで、起動時バンドルから分離済み。 |
| Integration effort | **Low**（`src/core/nlp/simple-ppdb-provider.ts` に統合済み）。 |
| Overlap with existing | 直接重複: `wording/simple-ppdb`、`DiagnosticsPanel` の候補ピッカー、`smell-mapping` の `paraphrase-candidate`。 |
| Security / maintenance | 静的 JSON で検証容易。最終コミット 2017-03-12、GitHub Release なし。更新は停止しており、データ拡充は自力対応が必要。 |
| Last release | Release なし。最終コミット **2017-03-12**。 |
| Access date | 2026-12-26 |
| Score | Q3 / B5 / I5 / P5 / L3 / M2 / S4 = **3.95** |
| Recommendation | **Adopt（継続）**。置換の安全性評価を追加し、辞書自体の差し替えは Sudachi/WordNet の PoC 後に判断。 |

### A-02. PPDB: Japanese（日本語言い換えデータベース）

| 項目 | 内容 |
| --- | --- |
| Official URL | <http://ahclab.naist.jp/resource/jppdb> |
| Purpose | 日英対訳コーパスから学習した一般ドメインの句レベルの言い換え DB。版 0.2.0（2014-10-07）。青空文庫、Common Crawl、EDICT、Wikipedia 日英京都関連文書対訳、Tanaka Corpus 由来。 |
| License | **CC BY-SA**（公式ページはバージョン明記なし。上流の EDICT/Wikipedia 部分は SA、現行 Simple PPDB は 3.0 と記載）。商用利用可・帰属表示・同一条件共有。 |
| Browser / WASM / WebGPU | 静的に変換可能だが、フルサイズはブラウザ常時配布に不向き。WASM/WebGPU 不要。 |
| Download size | S: 2.7M rules / 32MB、M: 4.3M / 51MB、L: 6.0M / 72MB、XL: 11.7M / 140MB、10best: 15.0M rules / 211MB。 |
| Memory / speed | **Unknown**。フルロードはメモリ・転送量とも非現実的。 |
| Integration effort | **High**（句アライメント・確率列の解析、固有名詞/文脈フィルタ、Simple PPDB との重複排除）。 |
| Overlap with existing | Simple PPDB の上流。句レベルの言い換え拡張に使えるが、現行は単語 1 トークン置換のみ。 |
| Security / maintenance | 静的データ。最終更新 2014-10-07、Release 0.2.0 のみで実質未保守。 |
| Last release | **0.2.0（2014-10-07）** |
| Access date | 2026-12-26 |
| Score | Q3 / B1 / I2 / P1 / L3 / M1 / S3 = **1.95** |
| Recommendation | **Reject（実行時）**。上流参照・研究比較用にとどめる。 |

### A-03. Japanese WordNet（wnja 2.1）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/bond-lab/wnja> / <https://bond-lab.github.io/wnja/> / Release: <https://github.com/bond-lab/wnja/releases/tag/v2.1> |
| Purpose | 日本語 WordNet。synset・語義定義・例文・語彙関係（**対義語 `antonym` 関係を含むことを配布 XML 内で確認**）を提供。v2.1 は 67,509 synsets（日本語語彙あり 57,885）、90,706 words、148,703 senses、67,064 定義、35,359 例文。 |
| License | **NICT Japanese WordNet License（WordNet 型パーミッシブ）**。Copyright 2009–2026 NICT / Francis Bond / Takayuki Kuribayashi。商用可・変更可・再配布可（著作権表示・免責・NICT 名の非推奨表示条件）。 |
| Browser / WASM / WebGPU | 静的パッケージ。tar.xz 4.56MB、展開 XML 48.95MB。必要な synset/relation だけ抽出して軽量 JSON 化すればブラウザ内 lookup 可能。WASM/WebGPU 不要。 |
| Download size | `wnja-2.1.tar.xz` **4,563,920 bytes**、`wnja-2.1.xml` 48,952,279 bytes、検索用 DB 等 21–67MB。 |
| Memory / speed | **Unknown**（未計測）。完全 XML のブラウザ内パースは重いため、ビルド時抽出が前提。 |
| Integration effort | **Medium**（WN-LMF 解析、Lindera 見出し語との照合、多義語の語義選択、帰属表示）。 |
| Overlap with existing | Simple PPDB の類義語・対義語補助、用語統一/語彙候補の拡張。現行の言い換え/用語機能と重複するが、語義・対義語の構造情報は新しい。 |
| Security / maintenance | v2.1 は **2026-10-24** リリース。活発な保守。XML パースは外部入力として安全に扱う。 |
| Last release | **v2.1（2026-10-24）** |
| Access date | 2026-12-26 |
| Score | Q4 / B4 / I3 / P5 / L5 / M4 / S4 = **4.10** |
| Recommendation | **Conditional**（類義語・対義語の補助辞書としてサブセット PoC。語義曖昧性と表示義務を確認）。 |

### A-04. JMdict（JMdict_e）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://www.edrdg.org/edrdg/licence.html> / <https://www.edrdg.org/pub/Nihongo/00INDEX.html> / <https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project> |
| Purpose | 日英・多言語の大規模辞書。見出し語、読み、品詞、語義、用例付き版もあり。日次更新。2026年5月から New Generation（NG）配布も開始。 |
| License | **CC BY-SA 4.0**。商用可。帰属表示、SA、辞書機能を画面表示する場合は画面内表示、定期的な最新版更新の義務あり。英語以外の翻訳部分は別著作権。 |
| Browser / WASM / WebGPU | 静的 XML を Worker で解析し、読み・語義だけの索引を IndexedDB/OPFS に置く構成が可能。WASM/WebGPU 不要。 |
| Download size | `JMdict_e.gz` **10,650,469 bytes**（展開 63,499,318 bytes）、`JMdict.gz` 22,282,626 bytes、`JMdict_e_examp.gz` 13,883,700 bytes（2026-12-26 時点の HEAD）。 |
| Memory / speed | **Unknown**（未計測）。フル XML 展開は重いため、事前索引化が必要。 |
| Integration effort | **Medium–High**（XML 解析・索引生成・表示 UI・帰属/更新義務の実装）。 |
| Overlap with existing | 既存の用語集・表記統一を補完する辞書引き/語義表示。言い換え候補そのものとは重複しない。 |
| Security / maintenance | EDRDG が日次更新（Last-Modified 2026-12-26 03:30 GMT）。活発。静的データだが配布物のハッシュ固定が必要。 |
| Last release | 日次スナップショット（**2026-12-26** 取得）。版番号なし。 |
| Access date | 2026-12-26 |
| Score | Q4 / B3 / I3 / P3 / L4 / M5 / S4 = **3.60** |
| Recommendation | **Conditional**（用語解説・読み補助のオプトイン辞書パック。フル同梱はしない）。 |

### A-05. SNOW T15 / T23（やさしい日本語コーパス）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://jnlp.org/GengoHouse/snow/t15> / <https://huggingface.co/datasets/SNOW-NLP/snow_simplified_japanese_corpus> |
| Purpose | 人手で「やさしい日本語」に書き換えた日英対訳付き平易化コーパス。**T15: 50,000 文**、**T23: 約35,000 文（HF 表記 34,300 例）**。やさしい日本語は UniDic 単語体系の 2,000 語。 |
| License | **CC BY 4.0**（公式ページに再配布可能と明記、HF カードも `cc-by-4.0`）。商用可・帰属表示・引用推奨。 |
| Browser / WASM / WebGPU | 評価専用データ。オフライン/CI で前処理可能。WASM/WebGPU 不要。 |
| Download size | T15 XLSX **3.5MB**（HF: download 3,634,132 bytes / 展開 7,218,115 bytes）、T23（HF: 34,300 例、3,641,507 bytes / 6,704,695 bytes）。 |
| Memory / speed | **Unknown**（評価データのため実行時性能対象外）。 |
| Integration effort | **Medium**（評価ハーネス・前処理スクリプト。本番バンドル不要）。 |
| Overlap with existing | Simple PPDB と将来の簡易化/言い換え候補の**評価ベンチマーク**。現行の暫定リーダビリティ指標の検証にも使える。 |
| Security / maintenance | 静的。公式ページ最終更新 2021-09-10。T15 は 2020-01-07 に誤り行修正。データ固定・ハッシュ管理が容易。 |
| Last release | T15 公開 2018-02-27、修正 2020-01-07（ページ更新 2021-09-10）。T23 は別途公開。 |
| Access date | 2026-12-26 |
| Score | Q4 / B5 / I4 / P5 / L5 / M2 / S4 = **4.25** |
| Recommendation | **Conditional（評価専用）**。本番同梱せず、評価専用ハーネスで活用。 |

### A-06. BCCWJ（現代日本語書き言葉均衡コーパス）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://clrd.ninjal.ac.jp/bccwj/> |
| Purpose | 書籍・雑誌・新聞・白書・ブログ・掲示板・教科書・法律等を横断する均衡書き言葉コーパス。約1億430万語（短単位）。現在は BCCWJ1 と BCCWJ2 に整理。 |
| License | NINJAL の利用規約。**少納言は無料・申込不要、中納言は要申請、オフライン版は有償契約（2年）**。商業利用は個別検討。中納言では機械学習用データ利用・ダウンロード不可、有料版申込を案内。**アプリへの再配布不可**。 |
| Browser / WASM / WebGPU | 実行時バンドル不可。オンライン検索/研究利用のみ。 |
| Download size | オンライン公開（104.3M 語）。オフライン有償メディアのサイズは **Unknown**（未入手）。 |
| Memory / speed | **Unknown**（実行時利用なし）。 |
| Integration effort | **Not applicable / Very High**。 |
| Overlap with existing | 語彙頻度・難易度・リーダビリティ評価の研究用基準。実行時機能との重複なし。 |
| Security / maintenance | データ版 2021.03、中納言 2.7.3、分類語彙表情報 2025.03。BCCWJ2 は 2026-03-24 公開開始。安定。 |
| Last release | BCCWJ1 データ版 2021.03（2025.03 分類語彙表更新）。BCCWJ2 2026-03-24 公開開始。 |
| Access date | 2026-12-26 |
| Score | Q5 / B1 / I1 / P1 / L1 / M4 / S3 = **2.40** |
| Recommendation | **Reject（製品実行時）**。語彙頻度研究は契約・研究利用の範囲でのみ参照。 |

### A-07. 日本語教育語彙表（JEV）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://jreadability.net/jev> / <http://jhlee.sakura.ne.jp/JEV/> |
| Purpose | 日本語教育用の約18,000語を収録。語義・用例・コロケーション・類義語・漢字レベル・語彙レベル・文化的発見記述文を検索。Ver.1.0（2015）、検索システム v2.8.3（2021-02-20）。 |
| License | **研究・教育利用に限定**。**二次配布不可**、商用不可、利用明記。用例・語義の一部はチュウ太プロジェクト由来、三省堂『日本語学習のためのよく使う順漢字2200』内容を含む。jReadability の辞書情報も転載を遠慮する旨記載。 |
| Browser / WASM / WebGPU | 二次配布不可のため同梱不可。Web 検索のみ。 |
| Download size | Excel ダウンロードはフォーム入力後。**サイズ Unknown**（未ダウンロード）。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **High（ライセンスで実質ブロック）**。 |
| Overlap with existing | 語彙難易度・類義語・語義表示。Simple PPDB の難易度情報が現行 JSON で非掲載なのは JEV 条件が理由。 |
| Security / maintenance | Ver.1.0（2015）、検索 v2.8.3（2021）。更新は限定的。利用条件が厳しい。 |
| Last release | Ver.1.0（2015）/ 検索システム 2.8.3（2021-02-20）。 |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I1 / P1 / L1 / M2 / S3 = **1.95** |
| Recommendation | **Reject（製品）**。ライセンス上同梱不可。研究評価でも個別に規約確認。 |

### A-08. 日本語機能表現辞書「つつじ」

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://sites.google.com/edu.teu.ac.jp/cl-lab/%E7%A0%94%E7%A9%B6/%E8%A8%80%E8%AA%9E%E8%B3%87%E6%BA%90/%E6%97%A5%E6%9C%AC%E8%AA%9E%E6%A9%9F%E8%83%BD%E8%A1%A8%E7%8F%BE%E8%BE%9E%E6%9B%B8%E3%81%A4%E3%81%A4%E3%81%98> |
| Purpose | 機能語・複合辞（機能表現）の9階層辞書。表層形 **16,801 件**、意味的等価クラス、表記派生・文体/難易度制御の研究資源。データは `tsutsuji-1.1u.zip`。 |
| License | **CC BY-SA 4.0**（2023-11-03 に CC BY-SA 3.0 から変更）。Copyright 松吉俊・佐藤理史。商用可・帰属表示・同一条件共有。 |
| Browser / WASM / WebGPU | 静的 zip 1.2MB。JSON 化してブラウザ内パターンマッチ可能。WASM/WebGPU 不要。 |
| Download size | **1.2MB**（`tsutsuji-1.1u.zip`）。 |
| Memory / speed | **Unknown**（未計測。静的マッチングのため軽量想定だが実測なし）。 |
| Integration effort | **Medium**（最長一致、表記ゆれ・活用、既存の助詞/冗長表現ルールとの重複整理、SA 帰属表示）。 |
| Overlap with existing | 機能表現・助詞・複合辞の検出。既存の `particle-repetition`、冗長表現、文体混在と補完関係。 |
| Security / maintenance | 研究資源として安定。ライセンス更新 2023-11-03、zip の更新日は Unknown。静的データ。 |
| Last release | `tsutsuji-1.1u.zip`（日付 **Unknown**、ライセンス更新 2023-11-03）。 |
| Access date | 2026-12-26 |
| Score | Q4 / B5 / I3 / P4 / L4 / M3 / S4 = **3.95** |
| Recommendation | **PoC**（機能表現の検出・言い換え候補。誤検知レビューと SA 対応確認後）。 |

### A-09. Sudachi 同義語辞書（synonyms.txt）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/WorksApplications/SudachiDict/blob/develop/docs/synonyms.md> / 生データ: <https://raw.githubusercontent.com/WorksApplications/SudachiDict/develop/src/main/text/synonyms.txt> |
| Purpose | Sudachi 辞書見出し語に同義語グループ・語義/ドメインタグ・表記ゆれ情報を付与。正規化・類義語提示向け。現行 `synonyms.txt` は 98,311 行。 |
| License | **Apache-2.0**（SudachiDict 本体と同一。docs/synonyms.md に明記）。商用可・再配布可・ライセンス/著作権表示。SudachiDict README は UniDic および NEologd の一部を含むと注記。 |
| Browser / WASM / WebGPU | 生テキスト 3.13MB を圧縮 JSON にして遅延ロード可能。WASM/WebGPU 不要。 |
| Download size | `synonyms.txt` **3,133,723 bytes（約3.0MiB）**。SudachiDict 本体（small 42.5MB / core 76.9MB / full 137.4MB）は不要。 |
| Memory / speed | **Unknown**（未計測。静的索引化で軽量な見込み）。 |
| Integration effort | **Medium**（Lindera/IPADIC の見出し語・品詞と Sudachi 見出しの対応、ドメインタグ、Simple PPDB との重複排除、提案のみ）。 |
| Overlap with existing | `wording/simple-ppdb` の同義語・語彙平易化と直接重複。ロードマップで「Sudachi 同義語辞書は未対応」と明記。用語統一にも応用可。 |
| Security / maintenance | 活発。SudachiDict **v20261015（2026-10-15）** で同義語追加。Apache-2.0。生テキストはハッシュ固定可能。 |
| Last release | SudachiDict **v20261015（2026-10-15）**。 |
| Access date | 2026-12-26 |
| Score | Q4 / B5 / I3 / P5 / L5 / M4 / S4 = **4.30** |
| Recommendation | **Conditional**（小規模 PoC で精度・フィルタ設計を確認後、採用候補）。 |

---

## 3. コーパス・評価データセット

### B-10. Universal Dependencies Japanese（UD_Japanese-GSD）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://universaldependencies.org/treebanks/ja_gsd/index.html> / <https://github.com/UniversalDependencies/UD_Japanese-GSD> |
| Purpose | 日本語係り受け treebank。r2.19 は **8,100 文 / 193,654 トークン**（news, blog）。UPOS・係り受け・UniDic 見出し等。日本語 UD は GSD / BCCWJ / KTC / Modern / PUD の5 treebank。 |
| License | **CC BY-SA 4.0**（LICENSE.txt で確認、公式ページも同旨）。商用可・帰属表示・SA。README は元文が著作権対象であり Google UDT 2.0 由来の例外/黙示ライセンスに依ると注記しており、原典の権利関係は確認を要する。 |
| Browser / WASM / WebGPU | 評価・学習用コーパス。実行時バンドル対象外。 |
| Download size | GitHub リポジトリサイズ約 **53MB**（GitHub API の size KB 基準）。配布アーカイブの正確なサイズは **Unknown**。 |
| Memory / speed | **Unknown**（評価専用）。 |
| Integration effort | 実行時は **High**、評価ハーネスなら **Medium**。 |
| Overlap with existing | 将来の係り受け・主語/目的語解析（roadmap の GiNZA/KWJA 構想）の評価基準。現行の複雑性スコアは正規表現ベースの述語推定。 |
| Security / maintenance | r2.19、最終コミット 2026-11-10。UD 標準として活発。原典著作権の注記に留意。 |
| Last release | **r2.19**（UD 2.19、タグ取得。最終コミット 2026-11-10）。 |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I2 / P1 / L4 / M4 / S3 = **2.60** |
| Recommendation | **Conditional（評価専用）**。実行時採用はせず、将来の構文解析 PoC の評価に限定。 |

### B-11. KWDLC（Kyoto University Web Document Leads Corpus）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/ku-nlp/KWDLC> / 解説: <https://nlp.ist.i.kyoto-u.ac.jp/edit.php?%E6%97%A5%E6%9C%AC%E8%AA%9E%E8%AB%87%E8%A9%B1%E9%96%A2%E4%BF%82%E8%A7%A3%E6%9E%90> |
| Purpose | Web 文書冒頭3文の言語注釈コーパス。**5,127 文書 / 15,381 文 / 252,984 形態素**。形態論・NE・係り受け・述語項構造（ゼロ照応含む）・**共参照（20,794 mentions）**・**談話関係**を収録。 |
| License | **リポジトリに明示ライセンスなし（GitHub license も未検出）**。README は NLP 研究への貢献目的の公開とし、Web 文書の著作権者許諾を得ておらず URL 等の出典情報も提供しない、削除/追加要望に応じると記載。**権利未整理のため再配布・商用利用は不可と扱う**。 |
| Browser / WASM / WebGPU | 評価・学習用。実行時利用なし。 |
| Download size | GitHub リポジトリ約 **31MB**（size KB 基準）。正確な配布アーカイブサイズは **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **High**（評価・学習用途。ライセンス確認が前提）。 |
| Overlap with existing | 共参照・談話関係・ゼロ照応は `unresolved-reference` / `ambiguous-subject` / 談話構成ルールの将来評価に有用。 |
| Security / maintenance | 最終コミット 2023-12-18、v1.1.1。更新は低調。Web 本文の権利・削除リスクあり。 |
| Last release | **v1.1.1（2023-12-18）** |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I1 / P1 / L1 / M2 / S2 = **1.90** |
| Recommendation | **Reject（製品/再配布）**。研究評価も権利・利用条件を個別確認した場合のみ。 |

### B-12. I-JAS（多言語母語の日本語学習者横断コーパス）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://www2.ninjal.ac.jp/jll/lsaj/ijas-search-info.html> / 規約: <https://chunagon.ninjal.ac.jp/static/I-JAS_TermsOfService.pdf> |
| Purpose | 日本語学習者横断コーパス。**日本語学習者 1,000 名 + 母語話者 50 名**、12 言語の母語、発話・作文、7 課題 12 タスク、背景情報、J-CAT/SPOT、音声・テキスト。2020年3月に全データ公開完了。 |
| License | NINJAL/中納言の利用規約。**中納言ユーザー登録 + I-JAS 利用申請が必要**。中納言登録ページは**商業利用不可**、機械学習用途は有料版申込を案内。オンラインで無償一般公開。規約 PDF の全文はテキスト抽出できておらず、再配布条件は要確認。 |
| Browser / WASM / WebGPU | 中納言オンライン検索のみ。実行時バンドル不可。 |
| Download size | 直接ダウンロード提供なし（オンライン検索）。サイズは **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **High（申請・ライセンスで実質ブロック）**。 |
| Overlap with existing | 学習者作文・誤り・習熟度の評価データ。実行時 GEC 等の研究評価向け。現行機能との直接重複なし。 |
| Security / maintenance | 学習者の背景情報を含むためアクセス制御・取扱い注意。2020年完成以降、大規模更新はなし。 |
| Last release | 1,050 名分を **2020年3月**公開完了（版番号なし）。 |
| Access date | 2026-12-26 |
| Score | Q5 / B1 / I1 / P1 / L1 / M3 / S2 = **2.25** |
| Recommendation | **Reject（製品）**。研究評価は申請・規約確認の上で個別に。 |

### B-13. TEC-JL（TMU Evaluation Corpus for Japanese Learners）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/koyama-aomi/TEC-JL> / 論文: <https://aclanthology.org/2020.lrec-1.26/> |
| Purpose | 日本語学習者向け文法誤り訂正（GEC）の評価コーパス。Lang-8 由来のノイズを整理し、評価用の誤り文→正解文ペアを提供。リポジトリは前処理スクリプトのみで、データは Google Form 経由。 |
| License | **リポジトリにライセンス記載なし**。データ取得フォームの条件に従う必要があり、Lang-8 コーパス由来の条件を継承。商用・再配布は **Unknown（要確認）**。 |
| Browser / WASM / WebGPU | 評価専用。実行時利用なし。 |
| Download size | データ本体は Google Form 経由で **Unknown**（リポジトリは約6KB）。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **High**（評価専用・利用条件確認）。 |
| Overlap with existing | 学習者 GEC の評価。現行の誤字/限定的ルール診断とは目的が異なる。 |
| Security / maintenance | 最終コミット 2021-12-17。研究成果物で更新は停止。 |
| Last release | Release なし。最終コミット **2021-12-17**（論文 LREC 2020）。 |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I1 / P1 / L1 / M1 / S2 = **1.80** |
| Recommendation | **Reject（製品）**。研究評価もフォーム条件・Lang-8 条件を確認してから。 |

### B-14. JGECM

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/hideyoshikato/JGECM> |
| Purpose | 複数誤りタイプを持つ日本語 GEC 評価コーパス。8 誤り種（助詞の削除/挿入/置換、語彙選択、表記、動詞、助詞・動詞以外の削除/挿入）。`JGECM_org.csv` と BCCWJ C-XML から評価ペアを生成するスクリプト。 |
| License | **データ（`JGECM_org.csv`）とスクリプトは CC BY 4.0**。ただしスクリプトで BCCWJ から生成したデータは **BCCWJ 利用規約に従う（NINJAL との利用契約が必要）**。生成物の商用/再配布は BCCWJ 条件で制限。 |
| Browser / WASM / WebGPU | 評価専用。実行時利用なし。 |
| Download size | `JGECM_org.csv` **171,266 bytes**、リポジトリ約 53KB。生成ペア全体は BCCWJ 入手が必要でサイズ **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **High**（評価専用。BCCWJ 契約・Python ビルド）。 |
| Overlap with existing | GEC 評価。現行に GEC 機能はなく、将来の誤り検出 PoC の評価向け。 |
| Security / maintenance | 最終コミット 2024-01-26。更新低調。BCCWJ 契約依存。 |
| Last release | Release なし。最終コミット **2024-01-26**。 |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I1 / P1 / L3 / M2 / S3 = **2.15** |
| Recommendation | **Conditional（評価専用）**。BCCWJ 契約が前提。実行時採用なし。 |

### B-15. JGLUE（Japanese General Language Understanding Evaluation）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/yahoojapan/JGLUE> |
| Purpose | 日本語 NLU ベンチマーク。MARC-ja（Amazon の MARC 配布終了に伴い現在は配布外）、JCoLA（別リポジトリ）、JSTS、JNLI、JSQuAD、JCommonsenseQA。JNLI: 20,073 / 2,434 / 2,508（train/dev/test）、JSTS: 12,451 / 1,457 / 1,589。 |
| License | **CC BY-SA 4.0**。商用可・帰属表示・SA。MARC-ja は利用不可。引用必須。 |
| Browser / WASM / WebGPU | 評価・学習専用。実行時利用なし。 |
| Download size | GitHub リポジトリ約 **7.5MB**（size KB 基準）。配布アーカイブの正確なサイズは **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **Medium**（評価ハーネスのみ）。 |
| Overlap with existing | NLI/STS による意味保持評価。言い換え候補の評価に利用可能。既存機能との直接重複なし。 |
| Security / maintenance | **v1.3.0（2025-03-31）**。Yahoo Japan / 早稲田大学の共同ベンチマーク。安定。 |
| Last release | **v1.3.0（2025-03-31）** |
| Access date | 2026-12-26 |
| Score | Q5 / B1 / I2 / P1 / L4 / M4 / S3 = **2.85** |
| Recommendation | **Conditional（評価専用）**。本番同梱せず、意味保持評価のベンチに利用。 |

### B-16. JSICK（Japanese Sentences Involving Compositional Knowledge）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/verypluming/JSICK> / <https://huggingface.co/datasets/hpprc/jsick> |
| Purpose | 英語 SICK を人手翻訳した日本語 NLI + STS データセット。語順・格助詞の摂動を加えた JSICK-stress（1,666 / 797 / 1,006 ペア）を含む。構成的意味理解の評価向け。 |
| License | **LICENSE ファイル・GitHub メタデータ・HF カードは CC BY-SA 4.0**。ただし README 本文に「CC BY 4.0」と記載があり**表記不一致**。保守的に **CC BY-SA 4.0 として扱い、著者確認まで商用判断を保留**。 |
| Browser / WASM / WebGPU | 評価専用。実行時利用なし。 |
| Download size | GitHub リポジトリ約 **1.3MB**（size KB 基準）。HF はデータスクリプト中心で、正確な生データサイズは **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **Medium**（評価ハーネスのみ）。 |
| Overlap with existing | 語順・格助詞・含意/類似度の評価。言い換えの意味保持・語順変更の安全性評価に有用。 |
| Security / maintenance | 最終コミット 2023-05-31。更新低調。TACL 2022 の研究成果物。ライセンス表記の確認が必要。 |
| Last release | Release なし。最終コミット **2023-05-31**。 |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I2 / P1 / L3 / M2 / S3 = **2.30** |
| Recommendation | **Conditional（評価専用）**。ライセンス表記の確認後、意味保持評価に利用。 |

### B-17. AdParaphrase v2.0

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/datasets/cyberagent/AdParaphrase-v2.0> / 論文: <https://arxiv.org/abs/2505.20826> |
| Purpose | 広告文の言い換えペアと人手選好データ。16,460 ペア、10 評価者。広告文ドメイン固有の言い換え・選好分析向け。 |
| License | **CC BY-NC-SA 4.0（非商用）**。商用利用は別途許諾が必要。帰属表示・SA。広告文の元データ権利にも留意。 |
| Browser / WASM / WebGPU | 評価専用。実行時利用なし。 |
| Download size | main parquet **1,147,198 bytes**、pt 合計約 0.57MB（総計約 1.7MB）。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **Medium（評価専用）**。 |
| Overlap with existing | 言い換え候補の選好評価。一般ビジネス文書・広告以外の日本語散文にはドメイン不一致。 |
| Security / maintenance | HF 最終更新 2025-05-28。ACL 2025 Findings。更新は限定的。非商用ライセンス。 |
| Last release | v2.0（HF 2025-05-28 / ACL 2025 Findings）。 |
| Access date | 2026-12-26 |
| Score | Q3 / B1 / I2 / P1 / L1 / M3 / S3 = **1.95** |
| Recommendation | **Reject（製品）**。非商用・ドメイン不一致のため、研究参考にとどめる。 |

---

## 4. モデル・推論ランタイム

### C-18. Transformers.js（`@huggingface/transformers`）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/docs/transformers.js/index> / <https://github.com/huggingface/transformers.js> / npm: <https://www.npmjs.com/package/@huggingface/transformers> |
| Purpose | ブラウザで Transformers モデルを実行する JS ライブラリ。内部で ONNX Runtime を使用。fill-mask、sentence-similarity、text2text-generation 等の pipeline を提供。Optimum で PyTorch/TF/JAX から ONNX 変換可能。 |
| License | **Apache-2.0**（npm メタデータでも確認）。モデル重み・データはモデルごとのライセンス。商用可・表示義務。 |
| Browser / WASM / WebGPU | **WASM（CPU）が既定**。`device: 'webgpu'` で WebGPU 実行可能だが、公式ドキュメントは「WebGPU API は多くのブラウザでまだ experimental」と警告。Web Worker で実行可能。モデルは ONNX 形式が必要で、量子化 dtype（q8/q4 等）推奨。 |
| Download size | npm パッケージ **v4.3.2** の unpacked size **9,990,867 bytes（約10MB）**。モデルは別途（例: 量子化 BERT 約111MB、T5 約1GB 等）。 |
| Memory / speed | **Unknown**（モデル依存。実ブラウザ計測なし）。 |
| Integration effort | **Medium–High**（Worker 統合、モデルの自己ホスト/遅延ロード、量子化、失敗時のフォールバック、revision/safety ゲート）。 |
| Overlap with existing | 将来の意味類似度評価・MLM 候補・簡易化/NLI PoC の実行基盤。現行の `nlp-controller` / NLP Worker に接続可能。現状は未使用。 |
| Security / maintenance | 活発。**v4.3.2（2026-10-28）**。既定では Hugging Face Hub からモデル取得するため、**自己ホスト・SHA 固定・CSP 制限**が必須。サプライチェーン面はモデル依存。 |
| Last release | **4.3.2（2026-10-28）** |
| Access date | 2026-12-26 |
| Score | Q4 / B5 / I4 / P3 / L5 / M5 / S3 = **4.20** |
| Recommendation | **Conditional**。モデル PoC がブラウザ性能・ライセンス基準を満たす場合のみ採用。 |

### C-19. ONNX Runtime Web（`onnxruntime-web`）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://onnxruntime.ai/docs/tutorials/web/> / <https://github.com/microsoft/onnxruntime> / npm: <https://www.npmjs.com/package/onnxruntime-web> |
| Purpose | ONNX モデルを Web アプリで実行する推論ランタイム。WebAssembly（CPU）、WebGL / WebGPU / WebNN の Execution Provider を提供。 |
| License | **MIT**（npm メタデータでも確認）。モデルは別ライセンス。商用可・表示義務。 |
| Browser / WASM / WebGPU | **WASM は全 ONNX 演算子対応**、WebGL/WebGPU/WebNN は対応演算子のサブセット（公式ドキュメント明記）。ブラウザ・GPU・ドライバ依存。Web Worker 利用可。カスタムビルドでサイズ削減可能。 |
| Download size | npm **1.31.1** の unpacked size **150,622,959 bytes（約144MiB）**。実際に配信する WASM/JS は選択ビルド・EP により削減可能（正確な配信サイズは構成依存で **Unknown**）。GitHub 最新 Release は **v1.32.0**。 |
| Memory / speed | **Unknown**（モデル・EP 依存。実測なし）。 |
| Integration effort | **Medium–High**（低レベル API、モデル変換/量子化、カスタムビルド、WASM パス/CSP、Worker）。 |
| Overlap with existing | Transformers.js の下位基盤。独自 ONNX の量子化・カスタム演算・低レベル制御が必要な場合のみ直接利用。 |
| Security / maintenance | 活発。GitHub **v1.32.0（2026-11-13）**、npm 1.31.1。パッケージ・配信アセットが大きく、自己ホストとバージョン固定が前提。 |
| Last release | GitHub **v1.32.0（2026-11-13）** / npm **1.31.1** |
| Access date | 2026-12-26 |
| Score | Q4 / B5 / I3 / P3 / L5 / M5 / S3 = **4.05** |
| Recommendation | **Conditional**。まず Transformers.js を検討し、独自ビルドが必要な場合のフォールバック。 |

### C-20. Ruri v3（cl-nagoya/ruri-v3-30m / 130m / 310m）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/cl-nagoya/ruri-v3-310m>（ほか `-130m`, `-30m`） / 論文: <https://arxiv.org/abs/2409.07737> |
| Purpose | 日本語汎用テキスト埋め込みモデル。ModernBERT-Ja ベース。v3 は 30m / 70m / 130m / 310m。30m: 37M params・256次元、130m: 132M・512次元、310m: 315M・768次元。最大 **8,192 トークン**、SentencePiece のみで外部形態素解析不要。JMTEB 平均 74.51 / 76.55 / 77.24。用途別プレフィックス（`検索クエリ: ` 等）。 |
| License | **Apache-2.0**（モデルカード）。商用可・表示義務。 |
| Browser / WASM / WebGPU | 公式配布は ModernBERT の safetensors。**公式 ONNX は未提供**。コミュニティ製 ONNX は存在（例: `mochiya98/ruri-v3-130m-onnx` の int8 133MB、`lc-studio/ruri-v3-30m-onnx` の fp32 147MB）が**非公式で監査必要**。Transformers.js のドキュメントは ModernBERT を列挙。量子化 ONNX で WASM/WebGPU 実行の PoC は可能だが性能は **Unknown**。 |
| Download size | 公式 F32: **30m 146.8MB**（36.7M params）、**130m 528.6MB**、**310m 1,258.5MB**（safetensors 実測）。 |
| Memory / speed | **Unknown**（30m/130m 量子化が候補。実ブラウザ計測が必要）。 |
| Integration effort | **Medium–High**（ONNX 変換またはコミュニティ ONNX の監査、埋め込み Worker、類似度評価、プレフィックス処理）。 |
| Overlap with existing | 言い換え候補の**意味保持の近似評価**。既存の文字列 diff・複雑性スコアとは重複しない。実行時提案の自動適用には使わない。 |
| Security / maintenance | HF 最終更新 **2025-04-17**。活発な研究グループ。Apache-2.0。コミュニティ ONNX を使う場合は出所・ハッシュ・同等性検証が必要。 |
| Last release | v3 シリーズ（HF 最終更新 **2025-04-17**、GitHub Release なし）。 |
| Access date | 2026-12-26 |
| Score | Q5 / B3 / I3 / P3 / L5 / M4 / S4 = **3.85** |
| Recommendation | **PoC**（30m/130m 量子化 ONNX を Worker で評価。意味保持評価の補助に限定）。 |

### C-21. GLuCoSE-base-ja-v2

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/pkshatech/GLuCoSE-base-ja-v2> |
| Purpose | 日本語汎用文埋め込みモデル（検索・意味類似度）。LUKE ベースの蒸留・多段対照学習。最大 512 トークン、768 次元、コサイン類似度。検索時は `query:` / `passage:` プレフィックス。CPU 実行可能とモデルカードに記載。 |
| License | **Apache-2.0**。商用可・表示義務。 |
| Browser / WASM / WebGPU | 公式配布は PyTorch safetensors 532MB。**公式 ONNX は未検出**。LUKE アーキテクチャの ONNX 変換・Transformers.js 対応は未確認。ONNX Runtime Web での実行は要検証。 |
| Download size | `model.safetensors` **532,299,592 bytes（約508MiB、133M params F32）**。 |
| Memory / speed | **Unknown**（CPU 実行可能との記載はあるがブラウザ実測なし）。 |
| Integration effort | **Medium–High**（ONNX 変換、プレフィックス処理、Worker）。 |
| Overlap with existing | 意味類似度評価の代替候補。Ruri v3 と役割が重複するため優先度は低い。 |
| Security / maintenance | HF 最終更新 **2024-09-27**。PKSHA により商用可能ライセンスで公開。公式 ONNX なし。 |
| Last release | v2（HF 最終更新 **2024-09-27**）。 |
| Access date | 2026-12-26 |
| Score | Q4 / B3 / I3 / P2 / L5 / M3 / S4 = **3.35** |
| Recommendation | **PoC**（Ruri との比較用。単独採用は推奨しない）。 |

### C-22. CyberAgent Japanese NLI model（xlm-roberta-large-jnli-jsick）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/cyberagent/xlm-roberta-large-jnli-jsick> / コード: <https://github.com/CyberAgentAILab/japanese-nli-model> |
| Purpose | 日本語 NLI クロスエンコーダ。文ペアに対し contradiction / entailment / neutral の3スコアを出力。XLM-R large を JGLUE-JNLI と JSICK で fine-tune。JNLI valid 90.9%、JSICK test 89.0%（公式 README）。 |
| License | **CC-BY-4.0**（モデル・リポジトリ）。商用可・帰属表示。学習データの JGLUE-JNLI / JSICK は CC BY-SA 4.0 のため、モデル配布・派生時の SA 影響は法務確認を要する。 |
| Browser / WASM / WebGPU | PyTorch 重み **2.24GB**、XLM-R large（24層・1024 hidden）。ONNX なし。ブラウザ実行は非現実的で、量子化・変換してもサイズ/メモリが大きい。WASM/WebGPU 性能は **Unknown**（実用外と判断）。 |
| Download size | `pytorch_model.bin` **2,239,711,213 bytes（約2.09GiB）**、tokenizer 約22MB。 |
| Memory / speed | **Unknown**（未計測だが大型モデルのため高コスト）。 |
| Integration effort | **High**（オフライン評価用途。実行時組込は非推奨）。 |
| Overlap with existing | 言い換えの含意・矛盾検出による意味保持評価。既存の文字列 diff と補完的だが、実行時には重い。 |
| Security / maintenance | HF 最終更新 **2022-10-24**。GitHub リポジトリは **archived**。研究用として凍結。 |
| Last release | Release なし。HF 最終更新 **2022-10-24**。 |
| Access date | 2026-12-26 |
| Score | Q4 / B1 / I2 / P1 / L4 / M1 / S3 = **2.30** |
| Recommendation | **Reject（実行時）**。研究評価で NLI が必要な場合のみオフライン利用を検討。 |

### C-23. BERT base Japanese v3（tohoku-nlp/bert-base-japanese-v3）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/tohoku-nlp/bert-base-japanese-v3> / 学習コード: <https://github.com/cl-tohoku/bert-japanese> |
| Purpose | 日本語 Masked Language Model（whole word masking）。12層・768 hidden・12 heads、語彙 32,768。CC-100 日本語 + 日本語 Wikipedia（2023-01-02 dump）で学習。MeCab（UniDic 2.1.2）+ WordPiece の単語トークナイズ。 |
| License | **Apache-2.0**（モデルカード）。商用可・表示義務。学習データ（CC-100 / Wikipedia）の条件は別途確認。トークナイザは `unidic-lite` を使用しており、辞書ライセンスは別途確認を要する。 |
| Browser / WASM / WebGPU | 公式は PyTorch 重み 447MB。公式 ONNX はなし。コミュニティの量子化 ONNX（`keisuke-miyako/bert-base-japanese-v3-onnx`、**111.4MB**）が存在。Transformers.js は fill-mask 対応。ただし **MeCab/UniDic 前処理が必要**で、既存 Lindera/IPADIC とはトークン境界が一致しない。WASM/WebGPU 性能は **Unknown**。 |
| Download size | `pytorch_model.bin` **447,406,217 bytes**、コミュニティ量子化 ONNX **111,379,041 bytes**。 |
| Memory / speed | **Unknown**（量子化 ONNX で候補だが、文書全体の MLM は高コスト）。 |
| Integration effort | **High**（UniDic 互換トークナイザのブリッジ、ONNX 変換/監査、マスク戦略、候補フィルタ、提案のみ）。 |
| Overlap with existing | MLM による語彙候補生成は Simple PPDB/Sudachi の補助になり得る。現行の固有名詞除外・文脈フィルタを再利用可能。 |
| Security / maintenance | HF 最終更新 **2023-05-19**。東北大学の安定モデル。公式 ONNX はなく、コミュニティ ONNX は供給網検証が必要。 |
| Last release | Release なし。HF 最終更新 **2023-05-19**。 |
| Access date | 2026-12-26 |
| Score | Q3 / B3 / I2 / P3 / L4 / M3 / S4 = **3.00** |
| Recommendation | **PoC**（低優先度。MLM 候補生成の研究検証。トークナイザ障壁が高い）。 |

### C-24. gector-ja（日本語 GEC モデル）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://github.com/jonnyli1125/gector-ja> |
| Purpose | GECToR 方式の日本語文法誤り訂正。BERT（`cl-tohoku/bert-base-japanese-v2`）+ 2 ヘッドでトークン編集タグを反復予測。Wikipedia 由来の合成誤り約1,984万文 + NAIST Lang-8 約607万文で学習。README は TEC-JL で GLEU 約0.81 と記載（独立検証なし）。 |
| License | **コードは Apache-2.0**。学習済み重みは Google Drive 配布で、**別途ライセンス・チェックサムの記載なし**。ベース BERT v2 は Apache-2.0、Lang-8 データ条件あり。重みの商用・再配布は **Unknown（法務確認必要）**。 |
| Browser / WASM / WebGPU | TensorFlow checkpoint + Python 前処理 + Flask デモ。**ONNX なし、ブラウザ非対応**。TensorFlow.js 変換も未提供。 |
| Download size | 重み zip は Google Drive 外部（サイズ **Unknown**、未取得）。リポジトリ約 **10.2MB**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **Very High**（モデル変換、編集タグ処理、再現性・安全性検証）。 |
| Overlap with existing | 文法誤り訂正。現行は誤字・限定的ルールのみ。誤修正リスクが高く「自動置換しない」方針と衝突。 |
| Security / maintenance | 最終 push **2023-08-04**。外部 Google Drive の重みはハッシュ不明で供給網リスク。保守低調。 |
| Last release | Release なし。最終 push **2023-08-04**。 |
| Access date | 2026-12-26 |
| Score | Q3 / B1 / I1 / P1 / L2 / M1 / S2 = **1.65** |
| Recommendation | **Reject（実行時）**。研究ベースラインとしても重みの権利・再現性確認が先。 |

### C-25. t5-base-japanese-snow-extended（文平易化モデル）

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://huggingface.co/KTaskn/t5-base-japanese-snow-extended> |
| Purpose | 日本語文を「やさしい日本語」に平易化する T5 seq2seq モデル。ベースは `sonoisa/t5-base-japanese-v1.1`。SNOW T15/T23 + 独自内部コーパス（非再配布）で学習。 |
| License | **CC-BY-SA 4.0**。商用可・帰属表示・派生物の SA。ベースモデルと SNOW コーパスのクレジットが必要。 |
| Browser / WASM / WebGPU | F32 safetensors **990.3MB**。Transformers.js は text2text-generation を一般にサポートするが、**このモデルの公式 ONNX は未検出**。量子化しても seq2seq 生成は重く、WASM/WebGPU 性能は **Unknown**。 |
| Download size | `model.safetensors` **990,345,064 bytes（約944MiB、247.6M params F32）**。 |
| Memory / speed | **Unknown**（未計測。ブラウザ生成は高コスト想定）。 |
| Integration effort | **High**（ONNX 変換/量子化、生成レイテンシ、意味改変ガード、候補提示 UI、SA 対応）。 |
| Overlap with existing | 文レベルの平易化・言い換え。現行は語単位 Simple PPDB と限定的な構文ルールのみで、意味改変リスクは高い。 |
| Security / maintenance | HF 最終更新 **2026-01-22**。個人メンテナで利用例少、品質・安全性の第三者評価なし。自己ホスト・固定が必要。 |
| Last release | Release なし。HF 最終更新 **2026-01-22**。 |
| Access date | 2026-12-26 |
| Score | Q3 / B2 / I2 / P1 / L3 / M2 / S3 = **2.25** |
| Recommendation | **Reject（実行時）**。オフライン研究 PoC のみ。製品の自動候補には使わない。 |

---

## 5. 読みやすさ資源

### D-26. jReadability

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://jreadability.net/> / <https://jreadability.net/sys/> |
| Purpose | 日本語文章の難易度を6段階で判定する研究・教育向け Web システム。語彙情報表示、学習モード、機能表現ハイライト等。JEV を辞書情報に使用。 |
| License | 利用規約上、**研究・教育利用に限定**。出力は実験的で保証なし。辞書情報の語義文・用例の転写は遠慮する旨。**オープンソースライセンスは未確認**、商用・再配布は不可と解釈。回帰式・アルゴリズムは評価中。 |
| Browser / WASM / WebGPU | Web アプリ。公式のローカル/WASM/API 提供は未確認。入力文をサービスに送る形態で、既存の「本文非送信」方針とは整合しない。 |
| Download size | Web サービス。JEV 辞書は別途。ダウンロードサイズ **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **High（ライセンス・JEV 依存でブロック）**。 |
| Overlap with existing | `MetricsDashboard` の暫定リーダビリティスコア、`sentence-complexity.ts` の複雑性指標と目的が近い。既存は正規表現ベースの暫定実装。 |
| Security / maintenance | サイト著作権 2013–2026。更新履歴は 2024-04-24 が最新（それ以前 2021-03-20 等）。研究ツールであり製品保証なし。 |
| Last release | Web サービス。更新履歴最新 **2024-04-24**（版番号なし）。 |
| Access date | 2026-12-26 |
| Score | Q3 / B2 / I2 / P3 / L1 / M2 / S2 = **2.30** |
| Recommendation | **Reject（製品）**。数式・研究知見の参照のみ。実装利用は許諾・法務確認後。 |

### D-27. リーディング・チュウ太

| 項目 | 内容 |
| --- | --- |
| Official URL | <https://chuta.cegloc.tsukuba.ac.jp/> |
| Purpose | 日本語読解学習支援システム。多言語辞書ツール、旧日本語能力試験準拠の語彙・漢字レベル判定、文型辞典、読解教材。1997年公開、最終更新 2021-03-16。 |
| License | **Copyright 1997–2021 Kawamura, Kitamura, Hobara, All rights reserved**。入力文は研究・学習者用教材開発に利用される場合がある旨を画面に表示。オープンライセンスなし。商用・再配布不可。 |
| Browser / WASM / WebGPU | Web CGI（EUC-JP）のみ。ローカル/WASM/API 提供なし。入力文の再利用・送信があり、プライバシー方針と不整合。 |
| Download size | Web サービスのみ。データ提供なし。サイズ **Unknown**。 |
| Memory / speed | **Unknown**。 |
| Integration effort | **Very High（データ/API なし、権利制限）**。 |
| Overlap with existing | 語彙レベル・漢字難易度。旧 JLPT 基準であり現行の静的診断とは重複が小さい。 |
| Security / maintenance | 最終更新 2021-03-16。レガシー CGI。入力再利用のプライバシー懸念。 |
| Last release | なし。最終更新 **2021-03-16**。 |
| Access date | 2026-12-26 |
| Score | Q3 / B1 / I1 / P1 / L1 / M1 / S1 = **1.50** |
| Recommendation | **Reject**。利用しない。 |

---

## 6. 比較表（重み付き評価）

> スコアは「ブラウザ内製品機能としての適合度」。評価専用データセットは Browser/Perf が低いため、役割列を参照すること。

| ID | 名称 | 種別 | Q(25) | B(20) | I(15) | P(15) | L(10) | M(10) | S(5) | 総合 | 推奨 | 役割・条件 |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| A-01 | Simple PPDB: Japanese | 言い換え辞書 | 3 | 5 | 5 | 5 | 3 | 2 | 4 | **3.95** | **Adopt** | Runtime（既存継続） |
| A-02 | PPDB: Japanese | 言い換え辞書 | 3 | 1 | 2 | 1 | 3 | 1 | 3 | **1.95** | Reject | 上流参照のみ |
| A-03 | Japanese WordNet 2.1 | 語彙 DB | 4 | 4 | 3 | 5 | 5 | 4 | 4 | **4.10** | Conditional | Runtime（サブセット PoC、帰属） |
| A-04 | JMdict | 辞書 | 4 | 3 | 3 | 3 | 4 | 5 | 4 | **3.60** | Conditional | Optional 辞書パック |
| A-05 | SNOW T15/T23 | 平易化コーパス | 4 | 5 | 4 | 5 | 5 | 2 | 4 | **4.25** | Conditional | Eval-only |
| A-06 | BCCWJ | 均衡コーパス | 5 | 1 | 1 | 1 | 1 | 4 | 3 | **2.40** | Reject | 研究契約のみ |
| A-07 | 日本語教育語彙表（JEV） | 語彙表 | 4 | 1 | 1 | 1 | 1 | 2 | 3 | **1.95** | Reject | 研究教育限定・再配布不可 |
| A-08 | つつじ（機能表現辞書） | 機能語辞書 | 4 | 5 | 3 | 4 | 4 | 3 | 4 | **3.95** | PoC | Runtime（要誤検知検証） |
| A-09 | Sudachi 同義語辞書 | 同義語辞書 | 4 | 5 | 3 | 5 | 5 | 4 | 4 | **4.30** | Conditional | Runtime（PoC→採用候補） |
| B-10 | UD Japanese-GSD | 係り受け treebank | 4 | 1 | 2 | 1 | 4 | 4 | 3 | **2.60** | Conditional | Eval-only |
| B-11 | KWDLC | 共参照・談話 | 4 | 1 | 1 | 1 | 1 | 2 | 2 | **1.90** | Reject | 権利未整理・研究のみ |
| B-12 | I-JAS | 学習者コーパス | 5 | 1 | 1 | 1 | 1 | 3 | 2 | **2.25** | Reject | 申請・商業不可・Eval-only |
| B-13 | TEC-JL | GEC 評価 | 4 | 1 | 1 | 1 | 1 | 1 | 2 | **1.80** | Reject | ライセンス不明・研究のみ |
| B-14 | JGECM | GEC 評価 | 4 | 1 | 1 | 1 | 3 | 2 | 3 | **2.15** | Conditional | Eval-only（BCCWJ 契約） |
| B-15 | JGLUE | NLU 評価 | 5 | 1 | 2 | 1 | 4 | 4 | 3 | **2.85** | Conditional | Eval-only |
| B-16 | JSICK | NLI/STS 評価 | 4 | 1 | 2 | 1 | 3 | 2 | 3 | **2.30** | Conditional | Eval-only（ライセンス表記確認） |
| B-17 | AdParaphrase v2.0 | 言い換え選好 | 3 | 1 | 2 | 1 | 1 | 3 | 3 | **1.95** | Reject | 非商用・広告ドメイン |
| C-18 | Transformers.js | 推論ライブラリ | 4 | 5 | 4 | 3 | 5 | 5 | 3 | **4.20** | Conditional | Runtime 基盤（モデル PoC 条件） |
| C-19 | ONNX Runtime Web | 推論ランタイム | 4 | 5 | 3 | 3 | 5 | 5 | 3 | **4.05** | Conditional | Transformers.js のフォールバック |
| C-20 | Ruri v3（30m/130m/310m） | 埋め込みモデル | 5 | 3 | 3 | 3 | 5 | 4 | 4 | **3.85** | PoC | 意味保持評価（量子化 ONNX） |
| C-21 | GLuCoSE-base-ja-v2 | 埋め込みモデル | 4 | 3 | 3 | 2 | 5 | 3 | 4 | **3.35** | PoC | Ruri との比較用 |
| C-22 | CyberAgent NLI | NLI モデル | 4 | 1 | 2 | 1 | 4 | 1 | 3 | **2.30** | Reject | Runtime 不適（Offline Eval のみ） |
| C-23 | BERT base Japanese v3 | MLM | 3 | 3 | 2 | 3 | 4 | 3 | 4 | **3.00** | PoC | MLM 候補生成の研究 |
| C-24 | gector-ja | GEC モデル | 3 | 1 | 1 | 1 | 2 | 1 | 2 | **1.65** | Reject | 重み外部・非ブラウザ |
| C-25 | t5-base-japanese-snow-extended | 平易化モデル | 3 | 2 | 2 | 1 | 3 | 2 | 3 | **2.25** | Reject | Runtime 不適（Offline 研究のみ） |
| D-26 | jReadability | 難易度判定 | 3 | 2 | 2 | 3 | 1 | 2 | 2 | **2.30** | Reject | 研究教育限定・参考のみ |
| D-27 | リーディング・チュウ太 | 語彙難易度 | 3 | 1 | 1 | 1 | 1 | 1 | 1 | **1.50** | Reject | 利用しない |

### 6.1 推奨区分の集計

| 区分 | 件数 | 対象 |
| --- | ---: | --- |
| Adopt | 1 | Simple PPDB: Japanese |
| Conditional | 10 | WNJA、JMdict、SNOW（Eval）、Sudachi 同義語、UD GSD（Eval）、JGECM（Eval）、JGLUE（Eval）、JSICK（Eval）、Transformers.js、ONNX Runtime Web |
| PoC | 4 | つつじ、Ruri v3、GLuCoSE v2、BERT base Japanese v3 |
| Reject | 12 | PPDB: Japanese、BCCWJ、JEV、KWDLC、I-JAS、TEC-JL、AdParaphrase v2.0、CyberAgent NLI、gector-ja、T5 SNOW、jReadability、チュウ太 |

---

## 7. 実行可能な次の5ステップ

1. **評価専用ベンチとライセンス台帳を先に作る（最優先）**
   - SNOW T15/T23、JGLUE（JNLI/JSTS）、JSICK、UD Japanese-GSD を**リポジトリに同梱せず**、ローカル評価スクリプトから取得・ハッシュ検証する仕組みにする。
   - 現行 Simple PPDB と言い換えルールの候補を「被覆率・人手サンプル精度・意味保持（人手 + NLI 参考値）・レイテンシ」で測るベースラインを取る。
   - 完了条件: 評価レポートが再現可能に生成され、各データのライセンス・帰属・取得条件が台帳化されている。CI には重い評価を入れない。

2. **Sudachi 同義語辞書の遅延ロード PoC**
   - `synonyms.txt`（3.13MB、Apache-2.0）を必要な列だけの圧縮 JSON に変換し、NLP Worker 側で遅延ロード。Lindera/IPADIC の見出し語・品詞と対応付け、固有名詞・専門語・同形異義語を保守的に除外する。
   - Simple PPDB と候補が重複する場合は優先順位を定義し、**すべて `fixKind: 'suggestion'`、自動置換なし**。UTF-16 オフセットの境界テストを追加。
   - 完了条件: エントリバンドル増加ゼロ、候補チャンクの実測サイズ・ロード時間・メモリを記録、誤検知サンプルレビューを実施。

3. **機能表現辞書「つつじ」の PoC**
   - 1.2MB zip（CC BY-SA 4.0）を JSON 化し、最長一致で機能表現を検出。既存の助詞重複・冗長表現・文体混在ルールと競合しないよう優先順位を整理し、検出のみ/提案のみで評価する。
   - 帰属表示と SA 条件をライセンス台帳へ登録。文書への自動適用は行わない。
   - 完了条件: 既存回帰テストへの影響ゼロ、手動サンプルで誤検知率と有用例を記録、採用判断を文書化。

4. **制限付き読みやすさ指標の検証（JEV/jReadability/チュウ太には依存しない）**
   - 現行 `sentence-complexity.ts` と MetricsDashboard の暫定スコアを、**SNOW の原文 vs 平易化文**などオープンデータで順位相関・識別性能を検証する。JLPT レベル等の対外的な断定はしない。
   - jReadability の数式・研究知見は参考文献として整理するにとどめ、サイト/辞書の再配布・商用利用は許諾なしに行わない。
   - 完了条件: 指標の限界・バイアス・評価結果を文書化し、UI の表現が「参考指標」に留まっていることをテストで担保。

5. **Ruri v3 の量子化 ONNX を意味保持評価の PoC として検証（採用は条件付き）**
   - 30m または 130m の量子化 ONNX（目安 130–150MB）を候補に、NLP Worker 内で WASM と WebGPU の初回ロード時間・メモリ・1文あたり推論時間を実ブラウザ計測する。コミュニティ ONNX を使う場合は出所・SHA-256・公式重みとの出力一致を検証する。
   - JSICK/JSTS の一部サンプルで、Simple PPDB 候補の意味保持スコアが人手判定と相関するか確認する。性能・ライセンス・プライバシー基準を満たさなければ、Transformers.js / ONNX Runtime Web の導入も見送り、辞書・ルール中心を維持する。
   - 完了条件: 実測ベンチ（cold start / RSS / p50・p95 / 端末差）と採用/不採用の判断基準を記録。失敗時も既存解析が継続するフォールバックをテストする。
