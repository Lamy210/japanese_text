# implement-syntax-visualization

## 背景
CodeMirror 上で品詞ハイライト・複雑性 Gutter・Markdown プレビューはあるが、係り受け・主語述語・条件分岐の関係図は未実装。係り受け解析器の標準導入はブラウザ互換性・サイズの理由で見送られている。

## 現状の課題
- 長文の読みにくさの原因が「複雑度スコア」以上に説明されない。
- 参照関係・修飾関係を視覚的に確認できない。

## 目的
既存の構文的手がかり（文分割・条件マーカー・括弧・スメル診断）から説明可能な構造ビューを段階的に提供し、将来の係り受け解析を差し込める境界を用意する。

## スコープ
- 文の節構造・条件節・主語候補の簡易可視化
- 診断からのジャンプとハイライト連動
- 係り受け Provider のインターフェース定義（実装は別途）

## 非スコープ
- 高精度な係り受け解析の独自実装
- 常時表示の複雑な図

## 機能要件
- 色だけに依存せずラベル・形状・テキストで区別。
- クリックで該当箇所へ移動。段階的開示。
- 解析不能時は非表示または簡易表示。

## 非機能要件
- 描画は軽量。大文書では選択文のみ表示。

## アーキテクチャ
`SyntaxProvider` インターフェースを定義し、以下の2つの Provider を用意する:
- **SimpleSyntaxProvider**: fast ルールのマーカーと文分割を利用するフォールバック実装（係り受け解析不要）
- **SasaraSyntaxProvider**: sasara を用いた文節単位係り受け解析（optional、ロード失敗時は SimpleSyntaxProvider にフォールバック）

Lindera WASM の `MorphToken` は `sasara-adapter.ts` で kuromoji トークン形式に変換して `parseSync()` に渡す。UI はエディタ選択と連動するパネル。

## OSS選定
- **sasara（簓）**: ブラウザ内係り受け解析の optional provider として採用検討。~460KB の線形モデル、UAS 86.7%（GSD）、0.1ms/sent。MIT（コード）/ CC BY-SA 4.0（モデル）。PoC 完了（commit `95e5635`）。詳細は `docs/research/syntax-visualization-reevaluation.md`
- GiNZA/KWJA は引き続きサーバー/ローカル Python オプションとして研究調査済み。ブラウザ標準としては不採用（`docs/research/dependency-parsing-decision.md`）

## UI仕様
選択文の「節構造」「条件」「主語候補」をカード表示。図は1経路のみ。

## データ構造
`SyntaxView { sentenceStart, clauses[], conditions[], subjectCandidates[] }`。

## 障害モード
Provider なし・文が長すぎる場合は省略表示。

## セキュリティ
ローカル処理のみ。

## テスト計画
簡易構造抽出の単体テスト、選択追従 E2E、アクセシビリティ（キーボード・読み上げ）。

## 受入条件
- 選択文の構造が説明可能で、診断ジャンプと整合する。
- 係り受け Provider 未導入（またはロード失敗）でも SimpleSyntaxProvider で動作する。
- sasara 使用時は CC BY-SA 4.0 の帰属表示が Settings UI と NOTICE ファイルに含まれる。
- ブラウザ内での sasara 推論がデバウンス時間内に完了する（既存 NLP Worker のタイムアウトに収まる）。

## 実装タスク
- [x] ~~sasara PoC（Lindera ↔ kuromoji トークン変換アダプタ）~~ — commit `95e5635`
- [x] ~~SyntaxProvider インターフェース定義~~ — commit `ae71ad5`
- [x] ~~SimpleSyntaxProvider（fast ルールベースのフォールバック）~~ — commit `ae71ad5`
- [x] ~~SasaraSyntaxProvider（ブラウザ内モデル配布 + Vite ビルド統合）~~ — commit `06d125d`
- [x] ~~CC BY-SA 4.0 ライセンス対応（NOTICE ファイル + Settings UI 表示）~~ — commit `06d125d`
- [x] ~~節構造・条件節・主語候補の抽出ロジック（sasara Bunsetsu ツリー → SyntaxView マッピング）~~ — commit `d5f68b1`
- [x] ~~選択連動 UI（DiagnosticsPanel / SyntaxView カード表示）~~ — commit `38de637`

## 依存関係
`integrate-japanese-linguistic-providers`。

## ロールバック
UI パネルを非表示にすれば既存エディタに影響しない。
