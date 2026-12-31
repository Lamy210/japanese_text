# P2-6 / P2-7 実現可能性調査

> 調査日: 2027-01-01
> 対象: research doc §5 P2-6（表形式化・文結合）、P2-7（外部 LLM オプトイン）
> 方針: 調査ドキュメントのみ。本ファイルに基づく実装は行わない。

## 1. P2-6: 表形式化・文結合・条件分離・語順変更

### 1.1 係り受け解析（Dependency Parsing）

表形式化や文結合には、文節間の修飾関係（主語・目的語の特定）が必要となる。

| 候補 | サイズ | 推論速度 | 精度 (UAS) | ブラウザ対応 | ライセンス | 判定 |
|---|---|---|---|---|---|---|
| **sasara** | ~460KB（モデル） | 0.1ms/sent | 86.7% (GSD) | ✅ npm/ブラウザ両対応 | MIT（コード）/ CC BY-SA 4.0（モデル） | **有望** |
| GiNZA v5.3.1 | 数百MB級 | 遅い | SOTA級 | ❌ Python/spaCy依存 | MIT | 不可 |
| CaboCha | 古い | - | - | ❌ ネイティブ依存 | GPL/LGPL | 不可 |
| Sudachi + KWJA | 207MB+ | 速い | SOTA級 | ⚠️ WASMビルドあり（Rust/candle） | Apache-2.0 | 過剰 |

**sasara（簓）**:
- 線形モデル（ニューラルネットワーク不使用）による文節単位の係り受け解析器。
- モデルは約460KB、推論は1文あたり約0.1ms（形態素解析を除く）。
- ブラウザではモデルJSONと kuromoji 辞書パスを注入することで動作する。
- 信頼度スコア（Platt-calibrated probability）を取得可能。
- **ライセンス上の注意**: コードは MIT だが、`model.json` は UD_Japanese-GSD の派生物のため CC BY-SA 4.0。商用利用は可能だが再配布・改変時に帰属表示と同ライセンスの適用が必要。japanese_text の既存ライセンスとの互換性を確認する必要がある。
- 取得元: https://github.com/iatosh/sasara （2027-01-01 取得）

### 1.2 日本語テキスト埋め込み（Embedding）

文結合の安全性評価（意味が変わっていないかの検証）には、文ベクトルのコサイン類似度が必要。

| 候補 | パラメータ | ダウンロードサイズ | ブラウザ対応 | ライセンス | 判定 |
|---|---|---|---|---|---|
| **Ruri v3 30m (q8)** | 37M | ~43.78 MB | ✅ ONNX/WASM (Transformers.js) | Apache-2.0 | **最有力** |
| Ruri v3 30m (fp32) | 37M | ~150 MB | ✅ ONNX | Apache-2.0 | サイズ大 |
| Granite-embedding 97m (q4f16) | 97M | ~148 MB | ✅ ONNX | Apache-2.0 | サイズ大 |
| Sarashina-embedding-v2 1B | 1B | GB級 | ⚠️ 重すぎる | - | 不可 |

**Ruri v3 30m**:
- 名古屋大学が開発した ModernBERT-Ja ベースの日本語埋め込みモデル。
- JMTEB ベンチマークで平均 74.51 を記録し、OpenAI `text-embedding-3-large`（73.97）を上回る。
- ONNX 変換版が公開されており、Transformers.js 経由でブラウザの WASM バックエンド上で CPU 推論が可能。
- q8 量子化で約43.78MB。初期ロードにダウンロードが必要だが、IndexedDB キャッシュで2回目以降はオフライン可。
- 取得元: https://huggingface.co/cl-nagoya/ruri-v3-30m , https://webai.show/models/ruri-v3-30m （2027-01-01 取得）

### 1.3 自然言語推論（NLI）

文結合や言い換えが元の意味と矛盾していないかを検証する棄却ゲートとして使用する。
research doc §3.5 の方針「NLI は棄却根拠にのみ使い pass の根拠にしない」に従う。

| 候補 | 精度 | 推論速度 | ブラウザ対応 | ライセンス | 判定 |
|---|---|---|---|---|---|
| **ja-nli-v1** | Acc 0.9612 (Macro F1 0.9612) | ~109ms/pair (CPU) | ✅ ONNX 同梱 | Apache-2.0 | **唯一の選択肢** |
| 多言語 mDeBERTa NLI (zero-shot) | 0.79〜0.81 | - | ⚠️ 巨大 | - | 不向き |

**ja-nli-v1**:
- Japan Open Data Lab が開発した日本語専用の小型 NLI モデル。
- 前提（premise）と仮説（hypothesis）を入力とし、含意/中立/矛盾の確率を返す。
- 既存の NLI データセットをライセンス上の理由で一切使用せず、パブリックドメインおよび OSS ドキュメントから合成データで学習。
- Apache-2.0 で ONNX ビルドが含まれており、Transformers.js でのブラウザ内推論が可能。
- CPU でペアあたり約109ms。lint デバウンス（1500ms）内で処理できるペア数に上限があるため、一括検証ではなくフォーカスされた文のみの適用に留めるべき。
- 取得元: https://dev.to/japanopendatalab/a-japanese-nli-checker-for-the-space-between-generation-and-trust-sealed-0961-zero-shot-5h52 （2027-01-01 取得）

### 1.4 P2-6 総合判定

| 操作 | 必要な基盤 | 実現可能性 | 結論 |
|---|---|---|---|
| **表形式化** | 係り受け（主語・目的語の抽出） | ✅ sasara で可能 | 設計フェーズへ進める |
| **文結合** | 埋め込み（意味類似度）+ NLI（矛盾検出） | ✅ Ruri v3 + ja-nli-v1 で可能 | 設計フェーズへ進める |
| **条件分離** | 係り受け + ルールベース | ✅ sasara + 既存ヒューリスティック | 設計フェーズへ進める |
| **語順変更** | 係り受け + 埋め込み | ⚠️ 安全評価が極めて困難 | research doc 方針通り「診断のみ」推奨 |

**未確認事項**:
- sasara のモデルライセンス（CC BY-SA 4.0）と japanese_text のライセンスの互換性
- Ruri v3 (~44MB) + ja-nli-v1 の同時ロード時のメモリ消費量（特にモバイルブラウザ）
- Transformers.js の ONNX Runtime Web が japanese_text の既存 Vite ビルドと競合しないか

---

## 2. P2-7: 外部 LLM オプトイン設計

> japanese_text の基本方針はローカルファースト・ブラウザ完結・LLMフリー。
> README も「文章・設定・解析結果を外部 API に送らず」と明記している。
> P2-7 は「既定は無効・本文送信の明示同意・送信前プレビュー」が要件。

### 2.1 アーキテクチャパターン

| パターン | 概要 | プライバシー | 実装コスト | 判定 |
|---|---|---|---|---|
| **A. ローカル LLM（WebGPU/WebLLM）** | Llama-3.2-1B 等をブラウザ内で推論 | ◎ 送信なし | 高（~GB級のモデルDL） | 将来的に有望だが現時点では重い |
| **B. ローカルデーモン連携** | Ollama / LM Studio 等の localhost API と通信 | ◎ ネットワーク外に出ない | 中（fetch localhost） | **推奨** |
| **C. 外部 API 直接送信** | ユーザー指定の API キーでクラウド LLM に送信 | △ 外部送信が発生 | 低 | 要・厳格なオプトイン UI |

**参考実装**:
- `offline-tldr`: Chrome 組み込みの Gemini Nano、または Ollama / LM Studio 等の localhost エンドポイントと連携し、ページ本文を外部に送信せずに要約するブラウザ拡張機能。
- `liBERTa`: ブラウザ拡張機能上で ONNX モジュールによる推論を完結させるモジュラー設計。
- 取得元: https://github.com/dkobia/offline-tldr , IEEE ICWS 2025 liBERTa 論文 （2027-01-01 取得）

### 2.2 設計メモの骨子

1. **既定オフ**: 設定画面に「外部 LLM 連携（実験的）」トグルを追加。デフォルトは `false`。
2. **接続先は localhost のみ許可（初期版）**: Ollama / LM Studio 等の `http://localhost:<port>` への接続のみを許容する。任意の URL を許可すると CORS や誤送信のリスクがあるため、P2-7 の初期フェーズでは除外する。
3. **送信前プレビューと明示同意**: LLM に送信されるプロンプト（原文と指示）をモーダルで表示し、「送信する」ボタンを押下した場合のみ `fetch` を実行する。
4. **レスポンスの扱い**: LLM の出力はそのまま適用せず、必ず `fixKind: 'suggestion'` として DiagnosticsPanel に提示する。`safe` には絶対昇格させない。
5. **プライバシーポリシーの更新**: README の「外部 API に送らず」の記述を「既定では送りません。ユーザーが明示的に有効化した場合のみ、ローカルホスト上のモデルと通信します」へ改訂する必要がある。

### 2.3 結論

パターン B（localhost 連携）を採用すれば、「本文を外部ネットワークに送信しない」という japanese_text のコアバリューを毀損せずに LLM の能力を活用できる。ただし、これは既存方針の拡張にあたるため、実装前にビジョンドキュメント（`docs/vision/schneewrite-roadmap.md` 等）の更新とユーザーへの周知計画が必要。
