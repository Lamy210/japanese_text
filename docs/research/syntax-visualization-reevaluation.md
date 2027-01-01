# syntax-visualization 再評価: sasara によるブラウザ内係り受け解析の可能性

> 調査日: 2027-01-01
> 対象: `openspec/changes/implement-syntax-visualization`
> 関連: `docs/research/dependency-parsing-decision.md`（2026-12-30）、`docs/research/p26-p27-feasibility.md`（2027-01-01）
> 方針: 調査ドキュメントのみ。本ファイルに基づく実装は行わない。

## 1. 背景

`implement-syntax-visualization` proposal は、係り受け・主語述語・条件分岐の関係図を提供することを目的としている。しかし、2026-12-30 の `dependency-parsing-decision.md` により、GiNZA/KWJA/KNP/Juman++ 等の依存解析器は「ブラウザ完結・ローカルファースト方針と両立しない」として不採用となった。

同決定の §8（ロールバック条件）には以下の3つが記載されている:

1. SchneeWrite がブラウザ完結からデスクトップ / ローカルサーバー型へ方針転換する
2. **日本語依存解析の純 WASM ビルド（モデル含む単体配布、50MB 以下、MIT 互換ライセンス）が公開され、性能・精度ベンチマークが公開される**
3. 既存の限定パターンヒューリスティックで解決できない診断ニーズが明確になる

2027-01-01 の P2-6 実現可能性調査で **sasara（簓）** が発見された。これは上記ロールバック条件 #2 を部分的に満たす候補である。

## 2. sasara の概要

| 項目 | 値 | 出典 |
|---|---|---|
| 名前 | sasara（簓） | https://github.com/iatosh/sasara |
| 種別 | 文節単位の係り受け解析器（bunsetsu-level dependency parser） | README |
| モデルサイズ | ~460KB（線形モデル、ニューラルネットワーク不使用） | README |
| 推論速度 | 0.1ms/sent（形態素解析を除く）、end-to-end 0.107ms/sent | README / docs/evaluation.md |
| 精度 (UAS) | 86.7% (GSD test)、87.27% (PUD out-of-domain) | README |
| ブラウザ対応 | ✅ npm パッケージ、モデルJSON + kuromoji 辞書パス注入で動作 | README "Browser usage" |
| コードライセンス | MIT | LICENSE |
| モデルライセンス | **CC BY-SA 4.0**（UD_Japanese-GSD の派生物） | README "License" |
| 信頼度スコア | Platt-calibrated probability を取得可能 | README "Confidence scores" |
| 入力 | 単一文（文分割は呼び出し側の責任） | README "Note" |
| 出力 | `Bunsetsu { index, tokens, surface, head, confidence? }` | README "Output format" |

### 2.1 ロールバック条件との照合

| 条件 | 判定 | 備考 |
|---|---|---|
| 純 WASM ビルド | ⚠️ **部分充足** | sasara 自体は TypeScript/JavaScript で、WASM ではない。ただしブラウザ内で動作し、外部ランタイム（Python/C++）を必要としない。「純 WASM」の要件は「ブラウザ完結」の実現手段として解釈できる |
| モデル含む単体配布 | ✅ 充足 | `model.json` (~460KB) + kuromoji 辞書で構成。npm パッケージとして配布 |
| 50MB 以下 | ✅ 充足 | モデル ~460KB。kuromoji 辞書は既存の Lindera IPADIC と共有可能なため追加コスト小 |
| MIT 互換ライセンス | ⚠️ **部分充足** | コードは MIT。ただし `model.json` は CC BY-SA 4.0（商用利用可・帰属表示必須・改変時は同ライセンス適用） |
| 性能・精度ベンチマーク | ✅ 充足 | GSD/PUD での UAS、end-to-end スループットが公開 |

### 2.2 ライセンス上の課題

`model.json` の CC BY-SA 4.0 は japanese_text の既存ライセンス（MIT）と以下の点で衝突する可能性がある:

- **SA（ShareAlike）条項**: `model.json` を改変した場合、改変物も CC BY-SA 4.0 で配布する必要がある
- **帰属表示**: UD_Japanese-GSD および Megagon Labs へのクレジットが必要
- **商用利用**: CC BY-SA 4.0 は商用利用を許可しているため、japanese_text の配布自体は問題ない
- **コードとの分離**: `model.json` はデータファイルであり、TypeScript コードとは分離して扱える。コード本体は MIT のまま、モデルのみ CC BY-SA 4.0 として明示的に区別することでライセンス汚染を回避できる

**結論**: ライセンスは管理可能だが、NOTICE ファイルへの追記と Settings UI でのライセンス表示が必要。

## 3. 既存 proposal との差分分析

### 3.1 変更が必要な項目

| 項目 | 現状 | 変更案 |
|---|---|---|
| OSS選定 | 「GiNZA/KWJA をサーバー/ローカルPythonオプションとして研究調査済み。ブラウザ標準は現時点で未採用」 | 「sasara をブラウザ内係り受け解析の optional provider として採用検討。GiNZA/KWJA は引き続きサーバーオプション」 |
| アーキテクチャ | 「SyntaxProvider インターフェースを定義し、簡易 Provider は fast ルールのマーカーと文分割を利用」 | 「SyntaxProvider インターフェースに sasara-backed provider を追加。簡易 Provider はフォールバックとして維持」 |
| 非機能要件 | 「描画は軽量。大文書では選択文のみ表示」 | 変更なし（sasara の 0.1ms/sent は十分軽量） |
| 受入条件 | 「係り受け Provider 未導入でも動作する」 | 変更なし（sasara は optional、ロード失敗時は簡易 Provider にフォールバック） |
| 依存関係 | `integrate-japanese-linguistic-providers` | 変更なし（sasara の統合はこのイニシアチブのスコープ内） |

### 3.2 変更が不要な項目

- **スコープ**: 「文の節構造・条件節・主語候補の簡易可視化」は sasara の出力（文節＋係り先）で実現可能
- **非スコープ**: 「高精度な係り受け解析の独自実装」「常時表示の複雑な図」は変更なし
- **機能要件**: 「色だけに依存せずラベル・形状・テキストで区別」「クリックで該当箇所へ移動」「解析不能時は非表示または簡易表示」はすべて維持
- **UI仕様**: 「選択文の『節構造』『条件』『主語候補』をカード表示。図は1経路のみ」は sasara の Bunsetsu ツリーで実現可能
- **データ構造**: `SyntaxView { sentenceStart, clauses[], conditions[], subjectCandidates[] }` は sasara の出力からマッピング可能
- **ロールバック**: 「UI パネルを非表示にすれば既存エディタに影響しない」は変更なし

## 4. 技術的実現可能性

### 4.1 sasara の統合アーキテクチャ

```
┌─────────────────────────────────────────────┐
│ DiagnosticsPanel / SyntaxView               │
│   ← SyntaxProvider.getSyntax(sentence)      │
├─────────────────────────────────────────────┤
│ SyntaxProvider (interface)                  │
│   ├─ SimpleSyntaxProvider (既存・フォールバック) │
│   └─ SasaraSyntaxProvider (新規・optional)    │
│       ← sasara.parse(tokens)                │
│       ← kuromojin.tokenize(text)            │
├─────────────────────────────────────────────┤
│ NLP Worker (既存)                            │
│   └─ Lindera WASM (形態素解析)               │
└─────────────────────────────────────────────┘
```

### 4.2 課題とリスク

| 課題 | リスクレベル | 緩和策 |
|---|---|---|
| kuromoji 辞書の追加ダウンロード | 中 | 既存の Lindera IPADIC との共有を検討。不可なら別途 ~10MB のダウンロードが必要 |
| sasara が単一文入力のみ対応 | 低 | 既存の `splitSentences()` で文分割後に順次解析 |
| CC BY-SA 4.0 の帰属表示 | 低 | NOTICE ファイル + Settings UI で対応 |
| Vite ビルドとの互換性 | 中 | PoC で検証が必要。sasara は ESM/CJS 両対応 |
| 既存 Lindera トークンとの互換性 | 高 | sasara は kuromoji トークンを期待する。Lindera トークンを kuromoji 形式に変換するアダプタが必要 |

### 4.3 Lindera ↔ kuromoji トークン変換

sasara の `parseSync(tokens)` は kuromoji のトークン形式を期待する。japanese_text は Lindera WASM を使用しているため、トークン形式の変換が必要となる。

| kuromoji フィールド | Lindera 対応 | 備考 |
|---|---|---|
| `surface_form` | `token.surface` | 直接マッピング |
| `pos` | `token.pos` | Lindera は IPADIC 品詞体系 |
| `reading` | `token.reading` | Lindera も reading を提供 |
| `basic_form` | `token.lemma` | Lindera の lemma が対応 |
| `word_position` | `token.start` | UTF-16 offset |

**結論**: トークン変換アダプタの実装は可能だが、品詞タグ体系の違い（IPADIC vs kuromoji）による精度劣化のリスクがある。PoC で実測が必要。

## 5. 結論と推奨

### 5.1 総合判定

sasara は `dependency-parsing-decision.md` のロールバック条件 #2 を**実質的に満たす**唯一のブラウザ内係り受け解析候補である。ただし以下の条件付きとする:

1. **Lindera ↔ kuromoji トークン変換の PoC** が成功し、精度劣化が許容範囲内であること
2. **CC BY-SA 4.0 のライセンス管理**（NOTICE + Settings UI）を実装すること
3. **kuromoji 辞書の追加ダウンロード** または Lindera 辞書との共有方案が確定すること

### 5.2 推奨する次のステップ

1. **PoC の実施**: `implement-syntax-visualization` の実装タスクの前に、sasara のブラウザ内動作検証と Lindera トークン変換のプロトタイプを作成する
2. **proposal の更新**: PoC 結果に基づき、OSS選定・アーキテクチャ・実装タスクを更新する
3. **ライセンス確認**: CC BY-SA 4.0 の帰属表示内容を最終確認し、NOTICE ファイルのドラフトを作成する

### 5.3 非推奨事項

- sasara を既定で有効化すること（optional provider としてオプトイン方式を維持）
- GiNZA/KWJA の再評価（`dependency-parsing-decision.md` の決定は維持）
- 語順変更操作への係り受け活用（research doc 方針通り「診断のみ」に留める）

## 6. 参照

- `docs/research/dependency-parsing-decision.md` — 依存解析の不採用決定とロールバック条件
- `docs/research/p26-p27-feasibility.md` — sasara の一次情報とブラウザ内 NLP 基盤の調査結果
- `openspec/changes/implement-syntax-visualization/proposal.md` — 既存 proposal
- https://github.com/iatosh/sasara — sasara GitHub リポジトリ（2027-01-01 取得）
