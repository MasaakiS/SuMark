# SuMark

Tauriベースのデスクトップ向けWYSIWYG Markdownエディターです。Markdownを書きながらリアルタイムにリッチテキスト表示を行います。

## 特徴

- 📝 **WYSIWYG 編集**: Markdown を書きながらリアルタイムにリッチテキスト表示
- 🎨 **豊富な機能**: GFM 準拠の Markdown 機能をフルサポート
- ⌨️ **キーボードショートカット**: 日付・日時の素早い挿入、各種書式設定
- 🖥️ **クロスプラットフォーム**: macOS / Windows / Linux 対応
- 🚀 **デスクトップアプリ**: Tauri を使った軽量なネイティブ実行環境
- 📊 **Mermaid 図**: フローチャート・シーケンス図などの図表表示
- 😀 **絵文字サポート**: `:smile:` 形式のショートコードと絵文字ピッカー
- 🗂️ **タブ UI**: 複数ファイルの同時編集
- 🕘 **クイックオープン**: 最近開いたファイル履歴から `Cmd/Ctrl+Shift+O` で素早く再オープン
- 🔄 **外部変更検知**: Git や他エディタによるファイル更新を検知し、非ブロッキングなバナーから再読み込み
- 💾 **セッション復元 & 自動バックアップ**: 前回のタブと未保存の下書きを自動退避し、次回起動時に自動復元
- 🧭 **アウトラインサイドバー**: 見出し構造を一覧表示し、クリックジャンプと現在位置ハイライトに対応
- ⚡ **スラッシュコマンド**: `/` 入力で各種ブロックをキーボードだけで素早く挿入
- 📝 **WYSIWYG ↔ ソース切替**: `Cmd/Ctrl+/` で生 Markdown ソース編集と WYSIWYG を即座に往復
- 🌙 **ダークモード / テーマ切替**: ライト・ダーク・システム連動に対応（オフライン完結）
- ▶ **トグル**: Notion 風の折りたたみブロック
- 📄 **PDF エクスポート**: Markdown を PDF に変換して保存
- 📋 **画像コピー**: 挿入画像をワンクリックでクリップボードにコピー
- 📥 **Notion エクスポート対応**: Notion の Markdown + CSV を Markdown + テーブルに自動変換

## 主な機能

### 基本編集
- **太字** (`Cmd/Ctrl+B`), **斜体** (`Cmd/Ctrl+I`), **取り消し線** (`Cmd/Ctrl+Shift+X`), **インラインコード** (`Cmd/Ctrl+E`)
- **見出し** (H1〜H6): `# ` 入力で自動変換
- **リンク挿入** (`Cmd/Ctrl+K`): カスタムダイアログで URL とテキストを入力
- **画像挿入**: ローカルファイル選択 / クリップボードから貼り付け
- **画像リサイズ**: 画像クリック後、右下のハンドルをドラッグしてサイズ変更
- **画像コピー**: 画像クリックで表示される「📋 Copy」ボタンで画像をクリップボードにコピー

### リスト
- **箇条書きリスト**: `- ` または `* ` で自動変換
- **番号付きリスト**: `1. ` で自動変換
- **タスクリスト**: `- [ ] ` または `[] ` / `[x] `（短縮記法）で自動変換、チェックボックス操作可能
- **ネストリスト**: Tab キーでインデント、Shift+Tab でアウトデント

### 書式・構造
- **引用** (`> `): 自動変換、空行 Enter で脱出
- **コールアウト / アラート（GFM アラート構文）** (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`): アイコン・色付き枠でレンダリング、ヘッダーから種別変更・削除、ツールバー挿入・自動変換に対応
- **YAML Frontmatter**: ファイル先頭の `--- ... ---` ブロックを折りたたみ可能なメタデータヘッダーとして表示・編集し、インデント・改行を保ったまま保存可能
- **コードブロック**: ` ``` ` + Enter で自動変換、言語指定でシンタックスハイライト
  - **コピーボタン**: 「Copy」（コードのみ）/「Copy #」（行番号付き）
  - **言語ドロップダウン**: クリックで言語を切り替え
- **テーブル**: ツールバーから挿入、右クリックで行/列の追加・削除
  - **行ドラッグ**: 行左端のハンドルをドラッグして行の順序を変更（マウス・タッチ対応）
  - **セル範囲選択**: マウスドラッグで連続するセルを矩形選択（選択範囲は1つの矩形）
  - **セル範囲コピー/貼り付け**: 選択セルをTSV形式でコピーし、TSV/HTMLテーブルを対応するセルへ貼り付け
  - **セル移動**: Tab/Shift+Tabで前後のセルへ移動、矢印キーで隣接セルへ移動
  - **列揃え**: 右クリックメニューから左揃え・中央・右揃えを設定、Markdown 保存時に区切り行（`|:---|:---:|---:|`）へ反映され再読み込み後も維持
- **トグル**: `>>> ` で自動変換、ツールバーから挿入、テキスト選択→トグル化にも対応
- **水平線**: `---` で自動変換
- **Mermaid 図**: コードブロック言語を `mermaid` に指定すると自動レンダリング（ダブルクリックで編集）
- **目次（TOC）自動生成**: ツールバーのボタンで見出しから自動生成

### 自動変換
- **ブロックレベル**: `# `, `- `, `1. `, `> `, `> [!NOTE] `, `---`, `[] `, `[x] `, ` ``` `, `>>> ` の入力で即時変換
- **スラッシュコマンド**: 行頭や空白直後に `/` を入力して各種ブロックをキーワード絞り込みで挿入
- **インライン**: `**太字**`, `*斜体*`, `` `コード` ``, `~~取り消し~~` の入力で即時変換
- **数式**: `$E=mc^2$` でインライン数式、`$$\sum_{i=1}^n$$` でブロック数式に自動変換（KaTeX）
- **リンク自動検出**: `https://...` に続けてスペースを入力すると自動的にリンクに変換
- **絵文字変換**: `:smile:`, `:fire:`, `:rocket:` などの入力で絵文字に自動変換

### 執筆体験・表示モード
- **アウトラインサイドバー** (`Cmd/Ctrl+Shift+L`): 見出し（H1〜H6）を左パネルに一覧表示し、クリックジャンプ・スクロール追従ハイライト・リアルタイム更新に対応
- **スラッシュコマンド（`/` メニュー）**: 見出し・リスト・タスク・テーブル・コードブロック・引用・コールアウト・トグル・水平線・Mermaid・目次・YAML Frontmatter・日時をキーボードだけで挿入可能
- **WYSIWYG ↔ Markdown ソース切替** (`Cmd/Ctrl+/`): ツールバーボタンまたはステータスバーのモード表示から生 Markdown 編集画面へ即座に切替可能（ソースモード中の直接保存・文字数カウント・タブ同期に対応）
- **ダークモード / テーマ切替**: ツールバーのテーマボタンから「ライト / ダーク / システム連動」をサイクル切替し、設定を永続化（コードハイライト配色も含めオフライン完結）

### ファイル・タブ管理
- **新規作成** (`Cmd/Ctrl+N`)
- **開く** (`Cmd/Ctrl+O`): 複数ファイル選択対応、重複検出
- **最近開いたファイル / クイックオープン** (`Cmd/Ctrl+Shift+O`): 過去に開いた・保存したファイル履歴を最大30件保持し、インクリメンタル検索・キーボード操作で素早く再オープン
- **複数の開き方に対応**: 開くボタンに加えて、ウィンドウへのドラッグ&ドロップ、アプリアイコンへのドラッグ&ドロップ、関連付け済みファイルのダブルクリックや「このアプリで開く」に対応
- **対応ファイル形式**: `.md`, `.markdown`, `.txt`
- **保存** (`Cmd/Ctrl+S`)
- **名前を付けて保存** (`Cmd/Ctrl+Shift+S`): 別名で保存
- **外部変更の検知と再読み込み通知**: 外部ツールでのファイル更新・削除を検知し、非ブロッキングな通知バナーから最新内容を再読み込み可能
- **セッション復元 & 自動バックアップ**: 開いていたタブと未保存の下書きをローカル（`AppLocalData`）へ自動退避し、次回起動時に自動復元
- **PDF エクスポート**: HTML 形式で出力し、ブラウザの印刷機能で PDF 化
- **タブ UI**: 複数ファイルの同時編集、タブ切替、タブ閉じ (`Cmd/Ctrl+W`)
- **ステータスバー**: ファイルフルパス表示、文字数・行数カウント、WYSIWYG / ソースモード表示・切替

### キーボードショートカット

| ショートカット | 機能 |
|:---|:---|
| `Cmd/Ctrl+N` | 新規作成 |
| `Cmd/Ctrl+O` | ファイルを開く |
| `Cmd/Ctrl+Shift+O` | 最近開いたファイル / クイックオープン |
| `Cmd/Ctrl+Shift+L` | アウトラインサイドバー表示切替 |
| `Cmd/Ctrl+/` | WYSIWYG ↔ Markdown ソース切替 |
| `Cmd/Ctrl+S` | 保存 |
| `Cmd/Ctrl+Shift+S` | 名前を付けて保存 |
| `Cmd/Ctrl+W` | タブを閉じる |
| `Cmd/Ctrl+B` | 太字 |
| `Cmd/Ctrl+I` | 斜体 |
| `Cmd/Ctrl+Shift+X` | 取り消し線 |
| `Cmd/Ctrl+K` | リンク挿入 |
| `Cmd/Ctrl+E` | インラインコード |
| `Cmd/Ctrl+F` | 検索（ハイライト / 次へ） |
| `Cmd/Ctrl+R` | 置換 |
| `Cmd/Ctrl+Z` | 元に戻す |
| `Cmd/Ctrl+Shift+Z` | やり直し |
| `Tab` / `Shift+Tab` | 表セル内: 次/前のセルへ移動、行末では次/前の行へ移動 |
| `↑` `↓` `←` `→` | 表セル内: 上下左右のセルへ移動 |
| `Esc` | 表セルの編集モードから選択モードへ移行 |
| `Ctrl+;` | 日付挿入 |
| `Ctrl+:` | 時刻挿入 |
| `Tab` | リスト内: インデント / コードブロック内: 4スペース |
| `Shift+Tab` | リスト内: アウトデント |

### 絵文字ショートコード（一部）

| ショートコード | 絵文字 | ショートコード | 絵文字 |
|:---|:---|:---|:---|
| `:smile:` | 😄 | `:heart:` | ❤️ |
| `:fire:` | 🔥 | `:rocket:` | 🚀 |
| `:tada:` | 🎉 | `:check:` | ✅ |
| `:thumbsup:` | 👍 | `:star:` | ⭐ |
| `:warning:` | ⚠️ | `:memo:` | 📝 |

ツールバーの絵文字ボタンからピッカーで選択することもできます。

### クリップボード
- **画像ペースト**: クリップボードの画像を Base64 で埋め込み
- **Excel/TSV ペースト**: タブ区切りデータをテーブルに自動変換
- **表セル範囲コピー**: マウスドラッグで選択した矩形範囲をTSV形式でコピー（`Cmd/Ctrl+C`）
- **表セル範囲貼り付け**: コピーしたTSV/HTMLテーブルを選択範囲の左上から対応するセルへ貼り付け（`Cmd/Ctrl+V`）
- **Markdown ペースト**: Markdown テキストを自動検出してリッチテキストに変換


## 非対応の Markdown 機能

以下の Markdown 拡張機能には対応していません：

| 機能 | 記法例 | 備考 |
|:---|:---|:---|
| **脚注** (Footnotes) | `[^1]` / `[^1]: 脚注テキスト` | Markdown-it 拡張で一般的だが標準 GFM には含まれない |
| **定義リスト** (Definition Lists) | `用語\n: 定義` | PHP Markdown Extra の拡張機能 |
| **ハイライト** (Highlight) | `==ハイライトテキスト==` | 一部のエディタ独自の拡張 |
| **上付き文字** (Superscript) | `^上付き^` | 標準 Markdown には含まれない拡張 |
| **下付き文字** (Subscript) | `~下付き~` | 標準 Markdown には含まれない拡張 |
| **略語** (Abbreviation) | `*[HTML]: Hyper Text Markup Language` | PHP Markdown Extra の拡張機能 |

## セットアップ

### 必要な環境

1. **Rust** (1.77.2 以上 / 最新安定版推奨)
   - macOS / Linux（WSL 含む）:
     ```bash
     curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
     ```
   - Windows: [rustup 公式サイト](https://rustup.rs/) から `rustup-init.exe` をダウンロードして実行

2. **Node.js** (22 LTS 以上 / 24 推奨)
   - [公式サイト](https://nodejs.org/)からダウンロード
   - ※ Node.js 16 / 18 / 20 などサポート終了（EOL）バージョンは対象外です

3. **Tauri CLI**（`npm ci` で自動インストールされるため、事前の個別インストールは不要）

### インストール

```bash
# 依存関係のインストール
npm ci

# 開発モードで起動
npm run dev
```

> ⚠️ **macOS について**
> 現在の配布物は未署名のため、初回起動時に Gatekeeper でブロックされる場合があります。
> その場合は「システム設定 → プライバシーとセキュリティ」から許可してください。
> どうしても起動できない場合は、アプリの場所に合わせて以下を実行してください（自己責任）：
> 
> ```bash
> # 例: アプリが /Applications にある場合
> sudo xattr -r -d com.apple.quarantine /Applications/SuMark.app
> ```

> ⚠️ **Windows について**
> - 現在の配布物は未署名のため、初回起動時に Windows Defender SmartScreen（「Windows によって PC が保護されました」）が表示される場合があります。その場合は **「詳細情報」→「実行」** をクリックして起動してください。
> - ポータブル版の ZIP は、そのまま実行せず任意のフォルダへ展開（解凍）してから `SuMark.exe` を起動してください。
> - 実行には [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/ja-jp/microsoft-edge/webview2/) が必要です（Windows 11 は標準搭載）。
> - ソースから開発・ビルドする場合は、[Microsoft C++ Build Tools](https://visualstudio.microsoft.com/ja/visual-cpp-build-tools/)（「C++ によるデスクトップ開発」ワークロード）が必要です。

## ビルド

### macOS向けビルド
```bash
npm run build:mac
```

Apple Silicon（aarch64）向けの`.app`が `src-tauri/target/aarch64-apple-darwin/release/bundle/macos/` に生成されます。Intel MacとDMG installerはサポート対象外です。

### Windows向けビルド
```bash
npm run build:win
```

### Linux / Chromebook向けビルド
```bash
# 事前にシステム依存パッケージをインストール（Ubuntu 24.04 / WebKitGTK 4.1）
sudo apt-get install -y libwebkit2gtk-4.1-dev libgtk-3-dev \
  libayatana-appindicator3-dev librsvg2-dev libssl-dev

npm run build:linux
```

`.deb` と `.AppImage` が `src-tauri/target/release/bundle/` に生成されます。
Chromebook では Linux 開発環境（Crostini）を有効にして `.deb` をインストールするか、`.AppImage` を直接実行できます。

### 全プラットフォーム
```bash
npm run build
```

## 使い方

1. アプリを起動
2. `Cmd/Ctrl+O`、ウィンドウへのドラッグ&ドロップ、アプリアイコンへのドラッグ&ドロップ、関連付け済みファイルのダブルクリックなどで Markdown ファイルを開きます
3. ツールバーのボタンやキーボードショートカットで素早く編集
4. `Cmd/Ctrl+S` で保存（Markdown 形式で出力）
5. 複数ファイルをタブで同時編集できます

## プロジェクト構造

```
.
├── src/                        # フロントエンド
│   ├── index.html              # メインHTML
│   ├── main.js                 # エントリーポイント（初期化・イベント）
│   ├── modules/                # 機能ごとの分割モジュール
│   │   ├── autoConvert.js      # 自動変換（Markdown→リッチテキスト）
│   │   ├── codeHighlight.js    # コードブロックハイライト
│   │   ├── editorZoom.js       # エディタズーム操作
│   │   ├── exportManager.js    # PDFエクスポート
│   │   ├── externalChangeWatcher.js # 外部変更検知・再読み込み通知
│   │   ├── fileManager.js      # ファイル操作（開く/保存）
│   │   ├── imageManager.js     # 画像挿入・リサイズ・コピー
│   │   ├── keyboard.js         # ショートカット・キーイベント
│   │   ├── markdown.js         # Markdown ↔ HTML 変換
│   │   ├── markdownExtensions.js # コールアウト・YAML Frontmatter 拡張
│   │   ├── mathRender.js       # KaTeX 数式レンダリング
│   │   ├── mermaidManager.js   # Mermaid 図表レンダリング
│   │   ├── nodeUtils.js        # DOM操作ユーティリティ
│   │   ├── outlineSidebar.js   # アウトライン（見出しナビゲーション）サイドバー
│   │   ├── pasteUtils.js       # ペースト処理（Markdown/テーブル対応）
│   │   ├── recentFiles.js      # 最近開いたファイル履歴・クイックオープン
│   │   ├── sessionRecovery.js  # セッション復元・自動バックアップ
│   │   ├── slashCommand.js     # スラッシュコマンド（/ メニュー）
│   │   ├── sourceMode.js       # WYSIWYG ↔ Markdown ソース切替
│   │   ├── tableManager.js     # テーブル操作（行列追加/削除など）
│   │   ├── tabManager.js       # タブ管理
│   │   ├── themeManager.js     # ダークモード・テーマ切替
│   │   ├── tocManager.js       # 目次生成・管理
│   │   ├── toggleBlock.js      # トグルブロック管理
│   │   ├── toolbarActions.js   # ツールバー関連（挿入/ダイアログ）
│   │   ├── undoRedo.js         # Undo/Redo スタック管理
│   │   └── utils.js            # 共通ユーティリティ
│   ├── styles/                 # スタイルシート（8ファイル）
│   │   ├── base.css
│   │   ├── layout.css
│   │   ├── editor.css
│   │   ├── markdown.css
│   │   ├── components.css
│   │   ├── dialogs.css
│   │   ├── print.css
│   │   └── theme-dark.css
│   └── vendor/                 # サードパーティライブラリ
├── src-tauri/                  # Tauri / Rust バックエンド
│   ├── src/                    # Rust ソース
│   │   └── main.rs             # Tauri メインプロセス
│   ├── Cargo.toml              # Rust 依存関係
│   ├── build.rs                # ビルドスクリプト
│   ├── tauri.conf.json         # Tauri 設定
│   └── icons/                  # バイナリに含めるアイコン
├── docs/                       # 設計・実装ドキュメント
├── test/                       # テスト（Playwright E2E 等）
├── scripts/                    # ビルド/解析用補助スクリプト
├── package.json                # Node.js 依存関係・npmスクリプト
├── CHANGELOG.md                # 変更履歴
└── README.md                   # このドキュメント
```

設計・実装に関する詳細ドキュメントは [docs/](docs/README.md) を参照してください。

## ライセンス

MIT

## AI による開発について

このプロジェクトは **GitHub Copilot (AI)** を活用して開発されました。コードの設計・実装・デバッグにおいて AI アシスタントとの対話的な開発プロセスにより構築されています。

## 開発者向け情報

### 使用技術
- **Tauri 2.11.6**: デスクトップアプリフレームワーク
- **Rust + chrono**: バックエンド（日付/時刻コマンド）
- **Marked.js 15.0.12**: Markdown → HTML 変換
- **Turndown.js 7.2.4 + GFM Plugin 1.0.2**: HTML → Markdown 変換
- **Highlight.js 11.11.1**: コードシンタックスハイライト
- **Mermaid.js 11.16.1**: 図表レンダリング（フローチャート、シーケンス図など）
- **KaTeX 0.18.2**: 数式レンダリング
- **DOMPurify 3.4.1**: HTML / SVG サニタイズ（XSS 対策）

### 再発防止の方針

- **共通の不変条件をテスト化**: コードブロックは「toolbar が pre より前」「toolbar / pre が 1 個だけ」「同じ幅で縦に積まれる」といった条件を共通ヘルパーで検査する
- **文脈の違いを横断して確認**: 通常段落だけでなく、タスクリスト、ネストリスト、引用、トグル、タブ切替後、保存後再読込後でも同じ条件を通す
- **DOM と見た目を両方見る**: 要素の存在だけでなく、`boundingBox()` やスクリーンショット差分で幅ずれ・位置ずれを検知する
- **selector を direct child に寄せすぎない**: `marked` や DOM の再構成で構造が一段深くなることがあるため、`li:has(input[type="checkbox"])` のように実際のレンダリング構造に合わせて検査する
- **保存・再読込の往復テストを維持する**: Markdown → HTML → Markdown の roundtrip を通し、レイアウト修正がデータ損失や変換崩れに波及しないか確認する

### カスタマイズ

- エディタのスタイルは `src/styles/` 内の各 CSS ファイルで変更できます
- 新しい機能は対応する JS モジュール（`src/*.js`）に追加できます
- Rustコマンドは `src-tauri/src/main.rs` に追加できます
