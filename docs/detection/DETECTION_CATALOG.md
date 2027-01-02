# Detection Catalog — Japanese Writing Toolkit / SchneeWrite

> 最終更新: 2026-12-26
> 関連: [言語学的な検出候補104件と詳細](../research/detection-catalog-linguistics.md) / [OSS調査](../research/oss-survey-textlint-nlp.md) / [評価・UX設計](../research/cognitive-load-ux-eval.md)

## 1. このカタログの使い方

- **実装済みルール**（87件）は `src/core/rules/providers/builtin.ts` に登録された正本から生成した一覧です。
- **検出候補**は研究調査（`docs/research/detection-catalog-linguistics.md`）に104件を整理し、その上位20件を「次の候補」に抜粋しています。
- すべての診断は原文の **UTF-16 オフセット**（`start`/`end`）で位置を返します。コード・URL・Markdown構造はルールごとにマスクされます。
- **Safe Fix** は表記・空白・句読点など機械的変換に限定し、文脈依存の修正は **Suggestion** または **none** とします。候補適用前には `src/core/rewrite/evaluate.ts` が数値・単位・日付・URL・コード・英字語・否定・条件・義務/推奨/任意の保持を検査します（fail-closed）。

## 2. 共通フィールド定義

| フィールド | 内容 |
|---|---|
| Rule ID | `カテゴリ/名前` 形式。設定・プリセット・スメル対応のキー |
| カテゴリ | style / wording / typography / markdown / reference / evidence（+ NLP由来の診断） |
| Tier | fast（入力中）/ deep（入力停止後）/ idle（文書全体・低頻度） |
| Provider | 現行は core-rule（形態素解析なし）。NLP 系は nlp-worker（IPADIC導入時のみ） |
| 検出範囲 | 診断の `start`〜`end`（UTF-16）。文・段落・行単位のルールはその範囲 |
| Severity | error（構文・参照の破綻）/ warning（明確な表記・構造の問題）/ info（確認候補・ヒューリスティック） |
| Confidence | 決定的パターンは高め、意味・文脈系ヒューリスティックは info の確認候補 |
| 改善候補 / 自動修正 | fixKind: safe（安全に適用可能）/ suggestion（差分確認の上で利用者可）/ none（助言のみ） |
| 意味変更リスク | 表記変換はなし、置換を伴う suggestion は中、確認のみは低 |
| 評価方法 | `tests/rules/*.test.ts` の正例・負例・境界・Unicode・マスク、`tests/corpus/*` の exact-span 評価、`scripts/benchmark-analysis.ts` の性能評価 |
| 実装状況 | 実装済み（正本登録）/ 部分実装 / 未実装（研究調査側に記載） |

## 3. 実装済みルール（81件・正本一覧）

カテゴリ別件数: style 30 / wording 16 / typography 13 / markdown 12 / reference 7 / evidence 3。
NLP 由来の診断（形態素解析が必要）: `wording/simple-ppdb`、`style/enumeration-list`、`wording/particle-repetition-morph`、`style/noun-chain-morph`。

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|

### evidence

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|
| `evidence/citation-comparison` | deep | info | 比較・性能を表す主張 (より高速、最も、改善、削減等) に対して、判定範囲内の出典 (計測条件・リンク) の有無を検査します。 |
| `evidence/citation-external-fact` | deep | info | 外部情報への言及 (「調査によると」「公式によると」「統計では」等) に対して、判定範囲内の出典リンクの有無を検査します。 |
| `evidence/citation-number` | deep | info | 数値・統計を含む主張 (%、金額、倍率、ms、GB、件数、市場規模等) に対して、判定範囲内の出典 (リンク) の有無を検査します。バージョン・ポート番号・HTTPステータス・日付は除外します。ヒューリスティック検出のため、判定範囲は設定で変更できます (文/段落/セクション)。 |

### markdown

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|
| `markdown/blockquote-blank-lines` | fast | info | 本文に隣接するMarkdown引用ブロックの前後に空行を設けるよう案内します。Markdownの構文エラーとは判定しません。 |
| `markdown/blockquote-spacing` | fast | info | Markdown引用行で「>」の後に半角スペースがない場合に案内します。引用の完全性・回答との対応は判定しません。 |
| `markdown/duplicate-heading` | fast | warning | 同じ階層に見出し名が重複している箇所を検出します |
| `markdown/empty-heading` | fast | warning | 見出し名がない空の Markdown 見出しを検出します |
| `markdown/empty-link-text` | fast | warning | テキストが空の Markdown リンクを検出します |
| `markdown/generic-link-text` | fast | info | 「こちら」「詳細はこちら」などリンク先が分かりにくい一般的な Markdown リンクテキストを検出します。読み手に内容が伝わる具体的なテキストを促します（自動修正なし）。 |
| `markdown/empty-table-cell` | fast | info | Markdown表の本文行にある空のセルを検出します |
| `markdown/heading-order` | deep | warning | Markdown見出しのレベルスキップを検出します (例: h1 の直後に h3)。階層を1つずつ下げることでアウトライン構造が正しく保持されます。コードブロック内の # は対象外です。 |
| `markdown/ordered-list-numbering` | fast | warning | 番号付きリストの項番が飛んでいる箇所を検出します (例: 1, 2, 4)。番号を振り直すか、意図した欠番か確認してください。 |
| `markdown/table-columns` | fast | warning | Markdownテーブルの行ごとの列数がヘッダーと一致しない箇所を検出します |
| `markdown/unchecked-task-item` | fast | info | 未完了のチェックボックス（- [ ]）を検出します |
| `markdown/unclosed-code-fence` | fast | warning | 閉じられていないコードフェンスがある箇所を検出します |

### reference

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|
| `reference/broken-anchor` | deep | warning | 文書内アンカー参照 ([text](#anchor) および [id]: #anchor) が文書内の見出しスラグ (GitHub風) に対応しない場合に検出します。 |
| `reference/duplicate-anchor` | idle | warning | 同じ見出しテキスト (同一アンカーを生成する) が複数存在する場合に検出します (GitHubは -1, -2 を付与します)。 |
| `reference/duplicate-id` | deep | warning | 同じ参照IDが複数回定義されている場合に検出します (最初の定義のみ有効)。 |
| `reference/empty-url` | deep | error | 空URLの参照定義 ([id]: のURLが空) および空URLのインラインリンク ([text]()) を検出します。 |
| `reference/malformed-url` | deep | error | 不正なURL構文 (閉じられていない <、URL直後の引用符なしタイトル等) を検出します。HTTPのオンライン死活確認はCORS制約により対象外です。 |
| `reference/undefined` | deep | error | 参照IDが定義されていない参照リンク ([text][id]) を検出します。レンダリング時にリンクが機能しないため、errorとして報告します。ショートカット参照 ([text] 単体) は通常の括弧と区別できないため検査対象外です。 |
| `reference/unused` | idle | info | 文書内で一度も使用されていない参照定義を検出します (document-wide解析)。未使用定義は削除を検討してください。 |

### style

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|
| `style/additive-conjunction-density` | fast | info | 「また」「さらに」「加えて」など異なる追加の接続詞が3文連続した場合、表現の整理を促します。文法の誤りとは断定せず、自動修正は行いません。 |
| `style/ambiguous-subject` | fast | info | 「が」が2つ続く心理述語の文で、主語が曖昧な箇所を検出します（形態素解析なし） |
| `style/business-document-structure` | fast | info | 冒頭の「問い合わせ回答」「相談メモ」「社内連絡」という明示タイトルに応じ、本文の項目見出しを確認します。順序・意味の正しさは判定しません。 |
| `style/clause-comma` | fast | info | 条件や理由などの節の直後に読点がない箇所を検出し、区切りの追加を提案します（形態素解析なし・自動修正なし）。 |
| `style/comma-count` | deep | warning | 一文に含まれる読点(、)の数が上限を超えていることを検出します。読点が多い文は複数の文への分割を検討してください。上限は設定から変更できます (デフォルト: 4個)。 |
| `style/consecutive-conjunction` | fast | info | 同じ段落で連続する文が同一の文頭接続詞（例:「しかし、」）を繰り返す場合、表現の整理を提案します。意味関係は判定せず自動修正もしません。 |
| `style/cross-paragraph-tone` | idle | info | 同じ見出し区間で複数段落にまたがる「です・ます調」と「である調」の混在を検出します。明示的な文末のみを対象とし、引用・箇条書き・混在段落を除外する控えめな判定です。自動修正はしません。 |
| `style/date-weekday-mismatch` | fast | warning | 日付に添えた曜日が実際の曜日と一致しない箇所を検出します（存在しない日付も含む） |
| `style/duplicate-sentence` | fast | info | 同じ文が文書内で繰り返されている箇所を検出します |
| `style/excessive-abbreviation` | fast | info | 1段落に未定義の略語 (ASCII大文字の頭字語) が多く現れる場合に、初出時の正式名称の明記や用語集への登録を促します。定義済み・用語集登録済みの略語は対象外です。自動修正は行いません。 |
| `style/honorific-consistency` | fast | info | 同じ氏名に「さん」「くん」が混在する場合だけ確認を促します。敬称の正否は判定せず、自動修正もしません。 |
| `style/list-count-mismatch` | fast | warning | 「以下の3点」などの件数表明と箇条書きの実際の項目数が一致しない箇所を検出します |
| `style/max-kanji-continuous-length` | fast | info | 漢字が連続する長さが上限を超えていることを検出します。長い漢字の連続は読みにくいため、送り仮名や読点での区切りを検討してください。上限は設定から変更できます (デフォルト: 6文字)。自動修正はしません。 |
| `style/meeting-minutes-sections` | fast | info | 冒頭に「議事録」と明記した文書について、参加者と決定事項の記載欄を確認します。内容の事実関係は判定しません。 |
| `style/missing-terminal-period` | fast | info | 段落の末尾が句点(。)で終わっていない散文を検出し、句点を付けた文をSuggestionとして提示します。見出し・リスト・引用・表・コード・HTML・水平線、および短すぎる行や括弧・記号で終わる行は対象外とし、自動修正はしません。 |
| `style/mixed-conjunction-density` | fast | info | 異なる種類の接続詞が連続した3文の冒頭に現れる場合、論理構成を見直す情報を表示します。追加接続詞だけの連続や同じ接続詞の重複は既存ルールへ委ね、意味の正誤や自動修正は行いません。 |
| `style/mixed-tone` | idle | warning | ですます調とである調の混在を段落単位で検出します (文体統一)。形態素解析を使わない決定論的な判定のため、明示的な文末表現 (です/ます系 と である/だ系) のみを対象とします。混在時は少数派の文体を報告します。 |
| `style/nested-clause` | fast | info | 条件・理由・逆接の節が一文に多く重なっている箇所を検出します（形態素解析なし） |
| `style/non-joyo-kanji` | fast | info | 常用漢字表にない漢字を検出し、仮名書きや言い換えの検討を促します (情報診断・自動修正なし)。 |
| `style/paragraph-density` | idle | info | 段落内の完結した文が目安より多い場合、段落の分割を検討するための情報を表示します。長い段落は誤りとは限らず、文章の論理性や意味を自動判定するものではありません。 |
| `style/particle-no-chain` | fast | info | 1つのまとまりの中に「の」が繰り返し現れる場合に、文の分割や言い換えを提案します。形態素解析は行わず、出現回数だけで判定します。自動修正はしません。 |
| `style/repeated-sentence-ending` | fast | info | 同じ段落で同じ文末表現 (「しました」「しています」等) が連続する場合に、文末の変化や文の統合を提案します。「です」「ます」だけの連続や、意味の判定は行いません。自動修正はしません。 |
| `style/reversed-date-range` | fast | warning | 開始日が終了日より後になっている日付範囲を検出します |
| `style/reversed-number-range` | fast | warning | 数値範囲の下限が上限と矛盾している箇所を検出します |
| `style/sentence-length` | deep | warning | 一文が長すぎる場合に検出します (textlint-rule-sentence-length)。長い文は読みやすさを損なうため、句点での分割を検討してください。上限は設定から変更できます (デフォルト: 100文字)。 |
| `style/sentence-split` | fast | info | 長い一文について、前の節が完結し次の節を新しい文として始められる読点の位置に、分割候補を提示します。候補は自動適用されません。 |
| `style/unclear-requirement` | fast | info | 仕様書・要件定義で要求が確定していない表現 (未定、TBD、検討中、なるべく、別途等) を検出します。判断条件・期限・測定可能な基準の明記を促す情報診断で、自動修正は行いません。 |
| `style/vague-quantity` | fast | info | 仕様書・要件定義で許容範囲が不明確な概数表現 (約10件、10件程度、数十件等) を検出し、下限・上限や許容値の明記を促します。自動修正はしません。 |
| `style/unresolved-reference` | fast | info | 「上記」「以下」などの参照先が文書内に見つからない箇所を検出します |
| `style/weak-specification` | fast | info | 仕様書・要件定義で基準が曖昧な要求表現 (適切に、必要に応じて、原則として、迅速に等) を検出します。判断基準・数値・例外条件の明記を促す情報診断で、自動修正は行いません。 |

### typography

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|
| `typography/alnum-width` | fast | warning | 全角英数字 (例: ＡＢＣ、１２３) を検出し、半角 (ABC, 123) への変換を Safe Fix として提示します。日本語文章では英数字は半角で統一するのが一般的です。コード・URL内は検査対象外です。 |
| `typography/brackets` | fast | warning | 括弧の対応を段落単位で検査します。閉じられていない括弧、対応する開き括弧のない閉じ括弧、種類の不一致を検出します。テーブル・引用・箇条書きも同じく段落として扱います。自動修正は行いません。 |
| `typography/date-format-consistency` | fast | info | 日付の表記形式（年月日・スラッシュ・ハイフン）が混在している箇所を検出します |
| `typography/full-width-space` | fast | warning | 文章中の全角スペース(U+3000)を検出します。半角スペースへの置き換えをSafe Fixとして提示します。日本語文字に挟まれた全角スペースは「不要スペース」ルールによる削除が優先されます。コードブロック・インラインコード・URL内は検査対象外です。 |
| `typography/hankaku-kana` | deep | warning | 半角カタカナを検出します (textlint-rule-no-hankaku-kana)。日本語文書では全角カタカナが標準です。 |
| `typography/invisible-separator` | fast | info | 文章中のゼロ幅スペース(U+200B)、WORD JOINER(U+2060)、途中に入ったBOM(U+FEFF)を検出します。意図的な改行制御である可能性もあるため、自動削除はしません。Markdownコード・URL・メタデータは除外します。 |
| `typography/katakana-long-vowel` | idle | info | 同じカタカナ語の長音符号 (ー) の有無が文書内で混在している場合に、表記の統一を提案します (サーバ/サーバー など)。 |
| `typography/nfd` | deep | error | NFD正規化された文字 (濁点が分解された文字) を検出します (textlint-rule-no-nfd)。OS間のコピペで混入することがあります。 |
| `typography/punctuation` | fast | warning | 句読点の表記を検査します。全角カンマ(，)は読点(、)、全角ピリオド(．)は句点(。)への置き換えをSafe Fixとして提示します。日本語文字に挟まれた半角カンマ・ピリオド、日本語に隣接する半角の!/?は Suggestion として提示します。 |
| `typography/repeated-punctuation` | fast | warning | 読点(、)や句点(。)が連続している箇所を検出します。連続した句読点は1つにまとめる Safe Fix を提示します。 |
| `typography/unit-notation-consistency` | fast | info | データ量の単位表記 (KB/KiB など) が文書内で混在している箇所を検出します |
| `typography/unnecessary-space` | fast | warning | 不要なスペースを検出します。(1) 日本語文字に挟まれたスペース、(2) 句読点・閉じ括弧の直前のスペース、(3) 開き括弧の直後のスペース、(4) 行末の単一スペース。いずれも Safe Fix として削除を提示します。行末の2連続スペースはMarkdownの改行(hard break)のため検査対象外です。 |
| `typography/version-notation-consistency` | fast | info | v1.2 と ver.1.2 などバージョン表記の接頭辞が混在している箇所を検出します |

### wording

| Rule ID | Tier | Severity | 説明 |
|---|---|---|---|
| `wording/ambiguity` | fast | info | 技術文書の信頼性を損なう曖昧表現 (と思われます、かもしれません、ある程度、なるべく等) を検出します。誤検出を避けるため、確度の高い語のみを対象としています。自動修正は行いません。 |
| `wording/common-typo` | fast | info | よくある日本語の誤字・誤表記について、小規模な辞書を使って訂正候補を提示します。引用・コード・URLなどを除外し、自動修正はしません。ブランド名や固有名詞は利用者が確認してください。 |
| `wording/double-honorific` | fast | info | 特定の二重敬語（例:「お読みになられる」）を検出します。文化庁の敬語指針に基づく限定的な辞書判定であり、文脈による適否は判断しません。修正候補は提案のみで自動整形しません。 |
| `wording/double-negative` | fast | info | 二重否定 (「〜ないことはない」「〜ないわけではない」等) を検出します。意味が取りにくい表現ですが、婉曲や強調の意図的な用法もあるため情報診断とし、自動修正は行いません。 |
| `wording/doubled-object-particle` | fast | info | 目的語の助詞「を」の直後反復（例:「資料をを確認」）のみを検出し、入力ミスの確認を促します。他の助詞や文法的に正常な連続文字まで拡張せず、自動修正は行いません。 |
| `wording/honorific-request` | fast | info | 「ご確認してください」など依頼時の敬語表現について、限定した語形だけを見直し候補として案内します。文脈で適切な依頼表現は変わるため自動置換はしません。 |
| `wording/kudasai-hiragana` | fast | info | 「〜て下さい」の「下さい」は補助動詞なので、ひらがなの「〜てください」と書きます。物を請う「水を下さい」は漢字が正しい形です。 |
| `wording/ng-word` | fast | error | ユーザーが登録したNGワード (禁止表現) を検出します。severity・メッセージ・置き換え語をエントリごとに設定できます。Advanced mode では正規表現を利用できます (不正な正規表現はスキップされます)。 |
| `wording/nominalized-action` | fast | info | 「確認を実施する」「検討を行う」などの名詞＋動詞の回りくどい表現を限定的に検出し、簡潔な表現の検討を促します。助詞のつながりや意味を変えるおそれがあるため、自動置換は行いません。 |
| `wording/ra-nuki` | fast | info | ら抜き言葉 (「見れる」「食べれる」等) を検出します。口語では一般的ですが、書き言葉では「見られる」「食べられる」が標準的な形です。 |
| `wording/redundancy` | fast | info | 辞書ベースで冗長な表現を検出します。表記ゆれ（行なう/出来る）はSafe Fix、目的語や活用に依存する短縮は診断のみに限定します。日本語の引用例とMarkdown引用は対象外です。 |
| `wording/repeated-phrase` | fast | info | 「について、について」など、読点を挟む限られた同一助詞句の直後反復を検出します。引用やMarkdown構造は除外し、文脈の判断と修正は利用者に委ねます。 |
| `wording/request-cushion-review` | fast | info | 「お手数をおかけしますが」などの定型句について、実際の依頼内容に合うか確認を促します。自動削除はしません。 |
| `wording/sa-ire` | fast | info | さ入れ言葉 (「行かさせて」「読まさせていただく」等) を検出します。五段動詞の使役形は「行かせて」「読ませて」が標準的な形です。 |
| `wording/tautology` | fast | info | 「まず最初に」など限定的な意味の重なりを検出し、簡潔化の検討を案内します。強調として適切な場合もあるため、文法の誤りと断定せず自動置換もしません。 |
| `wording/terminology` | fast | warning | 同一概念に対する表記ゆれを検出し、Preferred表記への統一を Safe Fix として提示します (例: Github/github → GitHub、ユーザ → ユーザー)。デフォルトの用語集は設定から編集できます。コード・URL内は検査対象外です。 |
| `wording/overgeneralization` | fast | info | 「必ず」「すべて」「絶対に」などの過剰な一般化・断定を検出します。近傍に例外語がある場合は除外します。自動修正は行いません。 |
| `wording/repeated-modifier` | fast | info | 「非常にとても」「さらにまた」など、程度副詞・強調語が隣接して重複している箇所を検出します。自動修正は行いません。 |
| `style/ambiguous-range-boundary` | fast | info | 「前後」「くらい」「最大」「最小」など、範囲・境界の基準が曖昧な表現を検出します。「以上/以下/超/未満」は技術文書で頻出かつ単位自明な場合が多いため対象外です。自動修正は行いません。 |
| `style/excessive-modification` | fast | info | 一文に修飾語・強調語が3回以上使われている箇所を検出します。主張がぼやけていないか確認してください。自動修正は行いません。 |
| `markdown/emphasis-density` | fast | info | 段落内の強調（太字・斜体・絵文字・感嘆符）が5件以上ある場合に視覚的ノイズとして案内します。自動修正は行いません。 |
| `markdown/long-heading` | fast | info | 見出しテキストが40文字を超える場合に、目次やアウトラインでの把握のしにくさを案内します。インライン記法は除外します。自動修正は行いません。 |

## 4. 次の検出候補（研究調査の上位20件）

詳細な検出条件・誤検知例・改善案は [detection-catalog-linguistics.md](../research/detection-catalog-linguistics.md) の各IDを参照。ここでは実装優先度と安全方針を示します。

| 順位 | ID | 候補 | カテゴリ | 必要解析 / 使用OSS | 想定Severity | 自動修正 | 意味変更リスク | 主な誤検知ガード | 実装状況 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | GR-06 | 助詞の誤用・欠落 | 文法・助詞 | 形態素解析 + 格フレーム辞書（Lindera/IPADIC, UniDic候補） | info | なし | 低（確認のみ） | 未知語・慣用句・複合動詞を除外し高確信のみ | 未実装 |
| 2 | GR-07 | 主語と述語のねじれ | 文法・助詞 | 係り受け解析（GiNZA/KWJAは将来PoC） | info | suggestion（限定） | 中 | 倒置・引用・会話文を除外 | 部分（ambiguous-subjectのみ） |
| 3 | SY-04 | 係り受けの曖昧さ・遠距離 | 構文 | 係り受け解析 | info | なし | 低 | 短文・詩的表現を除外、指標中心 | 未実装 |
| 4 | SY-05 | 並列構造の非対称 | 構文 | 形態素解析 | info | suggestion | 中 | 意図的省略・慣用句を除外 | 未実装 |
| 5 | SY-06 | 主語・述語の距離過大 | 構文 | 形態素解析 + 係り受け | info | なし | 低 | 主語省略・受動態を区別 | 未実装 |
| 6 | AM-05 | 範囲・境界の曖昧さ | 曖昧性 | fast regex + 数値解析 | info | suggestion | 中 | 明確な数学的用法は除外 | 実装済み（ambiguous-range-boundary） |
| 7 | AM-06 | 主語・行為者の省略 | 曖昧性 | 形態素 + 係り受け | info | なし | 低 | 文脈上明らかな場合は出さない | 未実装 |
| 8 | CT-01 | 指示語の参照先不明・遠距離 | 文脈・照応 | 形態素 + 候補探索 | info | なし | 低 | 候補一意なら出さない | 部分（unresolved-reference） |
| 9 | CT-03 | 指示語の多用・連続 | 文脈・照応 | fast regex / 密度 | info | なし | 低 | 会話文・引用を除外、閾値設定可 | 部分（認知負荷の参考指標） |
| 10 | CT-05 | 文脈依存の省略 | 文脈・照応 | 談話解析・人手レビュー | info | なし | 低 | 自動判定しない | 未実装 |
| 11 | LG-02 | 接続詞の論理不整合 | 論理 | 談話解析 | info | なし | 低 | 意味分類は誤りやすいため確認候補 | 未実装 |
| 12 | LG-03 | 逆接「が」の連続 | 論理 | 形態素 + 前後関係 | info | なし | 低 | 格助詞・引用・名詞節を除外 | 未実装 |
| 13 | LG-05 | 比較基準の欠落 | 論理 | fast regex + 文脈 | info | なし | 低 | 自明な比較・引用を除外 | 部分（出典ルール） |
| 14 | DN-03 | 漢語・名詞密度の高さ | 情報密度 | 形態素解析（メトリクス） | metric | なし | なし | 違反にせず専門文書で閾値調整 | 部分（認知負荷ダッシュボード） |
| 15 | DN-04 | 括弧・挿入句の多用 | 情報密度 | fast / 複雑性因子 | info | なし | 低 | 表記上の括弧・コード・引用を除外 | 部分（複雑性スコア） |
| 16 | DN-05 | 一文への複数論点混在 | 情報密度 | 形態素 + 節数 | info | suggestion | 中 | 分割は安全境界のみ | 部分（sentence-split） |
| 17 | CG-01 | 長文の連続 | 認知負荷 | fast 指標 | info | なし | 低 | 文書タイプで閾値緩和 | 未実装 |
| 18 | CG-03 | 読点の少ない長文 | 認知負荷 | fast 指標 | info | なし | 低 | 読点増加が常に正しいとしない | 未実装 |
| 19 | TY-07 | 同音異義語・誤変換 | 表記・誤字脱字 | 誤変換辞書 + 共起/格助詞 | warning/info | suggestion | 中 | 単独出現では警告しない | 部分（curated typo pack） |
| 20 | MD-07 | リンクテキスト・画像altの不明瞭さ | Markdown | Markdown構造解析 | info | なし | 低 | 装飾画像・既知UIリンクを除外 | 部分（empty-link-text） |

**次点**: VS-04 一行文字数、MD-06 ブロック周囲の空行、TD-06 API・コマンド表記、CM-04 質問の回答形式、LV-03 難易度メトリクス、ST-06 段落の主題文欠落。

## 5. 実装時の受入チェックリスト

- [ ] 正例・負例・境界値・Unicode（サロゲートペア）・コード/URLマスク・プリセット有効化のテスト
- [ ] `nativeRuleIds`（登録順）と `preset-coverage`（general/technical/strict 収録）の更新
- [ ] スメル分類へのマッピング（該当する場合）
- [ ] 自動修正は Safe Fix の範囲に限定し、Suggestion は `evaluateRewriteCandidate` の保護要素検査を通す
- [ ] 既存の正常文コーパスで誤検知が増えていないこと
- [ ] `vitest` / `tsc --noEmit` / `vite build` / Playwright の確認
