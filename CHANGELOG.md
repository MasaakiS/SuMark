# Changelog

すべての重要な変更点をここに記録します。セマンティックバージョニングに従います。

## [v2.1.1] - 2026.12.28
### 改善
- コードブロック内で `Shift+Enter`（Notion 互換）によりコードブロックを抜けて直後に段落を挿入できるよう対応（従来の `Cmd/Ctrl+Enter` も併用可能）
- コードブロック内で `Cmd/Ctrl+A` を押した際、エディタ全体ではなくコード本文のみを全選択するよう改善
- テーブルセル内のテキスト選択色（`::selection`）を高コントラストな青背景＋白文字へ変更し、フォーカスセル背景色（`.col-anchor`）と明確に見分けられるよう改善（ライト・ダーク対応）
- `README.md` に画面キャプチャ 4 枚（WYSIWYG・ダークモード・スラッシュコマンド・ソースモード）と解説を追加

### 修正
- 隣接する 2 つの表の境界（1 つ目の表の右端）で Enter を押した際、2 つ目の表のセル内へ飛び込まず表と表の間へ新しい段落を挿入するよう修正
- 連続するコードブロックの最終行で `↓` キーを押した際、末尾の終端改行（`\n`）により最終行判定が漏れて次のコードブロックへ移動してしまう不具合を修正

### テスト
- `npm run test:lint`: CSS-JS 整合性チェック通過
- Playwright E2E テスト: `02-markdown.spec.js`（37件）・`04-table.spec.js`（39件）全件通過（新規回帰テスト 3 件を追加）

## [v2.1.0] - 2026.12.27
### 追加
- 拡張 Markdown 構文 6 機能に対応（コードブロック保護・双方向ラウンドトリップ・ダークモード対応）
  - **ハイライト** (`==強調テキスト==` → `<mark>`): ツールバーボタン・`Cmd/Ctrl+Shift+H`・入力時の自動変換・PDF 出力に対応
  - **上付き文字** (`^上付き^` → `<sup>`) / **下付き文字** (`~下付き~` → `<sub>`): ツールバーボタンを追加し、`~~取り消し線~~` および数式入力（`$...$` / `$$...$$`）と衝突しないよう分離、自動変換・往復保持に対応
  - **脚注** (`[^1]` / `[^1]: 脚注テキスト`): 参照番号クリックでのジャンプ・ハイライト、`↩` 戻るリンク、ツールチッププレビュー、複数行継続・ラベル保持に対応
  - **定義リスト** (`用語\n: 定義` → `<dl><dt><dd>`): 複数定義・複数用語のレンダリングと往復保持に対応
  - **略語** (`*[HTML]: Hyper Text Markup Language` → `<abbr title="...">`): 単語境界・コード保護下で本文へツールチップ付き点線下線を適用し、文書末尾の折りたたみブロックで定義を編集・往復保持可能
- 通常のコピー操作（`Cmd/Ctrl+C`）でリッチテキスト（HTML）とプレーンテキストの両方を同時にクリップボードへ保存するよう統一（macOS / Windows / Linux 共通）
  - エディタ専用 UI 部品（Copy ボタン・行番号・削除ボタン・Frontmatter/略語メタブロック等）を除去し、コールアウトのプルダウンをラベル表記へ、タスクリストのチェックボックスを `☑` / `☐` へ整形したライトテーマ基準の HTML を書き込むことで、Word・メール・Google ドキュメント等へ崩れず貼り付け可能
  - テーブルの複数セル矩形選択コピーも装飾保持 HTML＋RFC 4180 クォート付き TSV の両方を書き込むよう拡張（Windows WebView2 の `ClipboardItem` 経路にも対応）

### 修正
- 最下行の見出し・コードブロック・テーブルセル・タスクリストでの Enter 改行、テーブル最終行の Tab 行追加／セル移動、およびブロック要素挿入時にカーソル位置へスクロールが追従しない不具合を修正（`scrollCaretIntoEditorView()` / `scrollElementIntoEditorView()` を追加）
- テーブルセル末尾の見た目上見えない単独 `<br>`（`contenteditable` による自動挿入等）を Markdown 保存・ソース変換時に除外するよう修正（セル途中の意図した `<br>` 改行は保持）
- テーブルセル内で目次（TOC）・Mermaid 図・見出し（ボタンおよび `# ` 自動変換）が作成できてしまい保存・再読込時に表が崩れる不具合を修正し、GFM テーブルセル内に入れられないブロック要素の挿入を一貫して禁止
- HTML テーブル貼り付け（`parseHtmlTable()`）でセル内の安全なインライン HTML（改行 `<br>`・ハイライト `<mark>`・太字・リンク等）を保持し、TSV 貼り付け（`tsvToHtmlTable()`）もクォート付き複数行セルに対応するよう改善
- Turndown の打ち消し線出力を常に 2 本チルダ（`~~text~~`）へ統一し、下付き文字（`~text~`）との保存→再読み込み時の衝突を解消
- `setMarkdown()` 実行時に Frontmatter / 脚注 / 略語を抽出した後も、ソースモードへ元の全文 Markdown を正確に同期するよう修正

### テスト
- `npm run test:lint`: CSS-JS 整合性チェック通過
- Playwright E2E テスト: 新規テストおよび回帰テスト全件通過（`22-extended-markdown-and-rich-copy.spec.js`・`02-markdown.spec.js`・`04-table.spec.js` 等）

## [v2.0.6] - 2026.12.23
### 追加・改善
- 旧バージョン（v2.0.4 以前）の不具合で Markdown 内に書き込まれてしまった `http://asset.localhost/...` / `asset://...` 形式の壊れた画像パスを自動復元・修復する機能を追加
  - 元パスが参照不可（権限エラー・移動済み・ファイル不在等）の場合、現在開いている Markdown ファイルと同フォルダ（またはサブフォルダ構成一致先）の同名画像を自動探索して `blob:` URL で復元表示
  - 自動復元した画像はエディタ上で赤枠（`.img-path-recovered`）とホバーツールチップで明示し、トースト通知で件数を案内（印刷・PDF 出力時は枠線を自動除去）
  - 次回ファイル保存時（`Ctrl+S` / `Cmd+S`）に自動で相対パス（空白は `%20` エンコード）へ修復し、保存完了後に赤枠表示を解除

### 修正
- 「ソース」表示モードのままファイルを開いた（または再読み込みした）際に、ソースエディタが空のまま表示されない不具合を修正（`setMarkdown()` 実行時にソースモード中であれば `#sourceEditor` と文字数表示を即時同期）

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- Playwright E2E テスト: 289件通過、1件スキップ（`21-image-resolution.spec.js` に 2件、`19-ux-enhancements.spec.js` に 1件を追加）

## [v2.0.5] - 2026.12.17
### 修正
- 各 OS（Windows / macOS / Linux）およびネットワーク共有（UNC パス・NAS・隠しフォルダ等）で Markdown 内の埋め込み画像が表示できない問題を根本修正
  - `setMarkdown()` 内で `marked` + `DOMPurify` 後のオフスクリーン DOM 上で全 `<img>` のパスを一元解決する方式へ移行（`..` / `./` / 絶対パス / `file://` / UNC / `<...>` / タイトル付き / 参照形式 / シングルクォート HTML に対応）
  - 元の記述を `data-orig-src` に保持し、Turndown 保存時に元パスをそのまま復元することで、Windows の `http://asset.localhost/` 混入・括弧入りファイル名破損・フォールバック画像の重複保存を防止
  - `tauri.conf.json` の `assetProtocol.scope` に `requireLiteralLeadingDot: false` と UNC / 拡張パス（`//?/**`, `//?/UNC/**`）を追加
  - Rust コマンド `read_image_file` を追加し、`assetProtocol` で読み込み失敗したローカル / UNC 画像を `blob:` URL で自動フォールバック表示（PDF 出力も `http://asset.localhost/`・`blob:`・`read_image_file` に対応）
  - `normalizeFilePath()` の `file://server/share/...` 形式 UNC パス正規化バグを修正

### 改善
- 外部ネットワーク画像（オフライン・認証必須・リンク切れ）やネットワーク共有の権限エラー・接続断・ファイル不在など、読み込み不可時の原因を `.img-error-reason` として分かりやすく表示（ダークモード対応）

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- `cargo check --manifest-path src-tauri/Cargo.toml`: Rustビルドチェック通過
- Playwright E2E テスト: 286件通過、1件スキップ（`test/playwright/21-image-resolution.spec.js` 6件を追加）

## [v2.0.4] - 2026.12.16
### 修正
- タスクリスト等で日本語 IME 変換を確定する 1 回目のリターン（Enter）押下時に、変換確定と改行が同時に発生する不具合を修正
  - macOS WebKit で `compositionend` が `keydown(Enter)` より先に発火するイベント順序に対応した共通判定 `isImeKeyEvent(e)` を追加し、`keyboard.js` および `slashCommand.js` へ適用（1 回目のリターンは変換確定のみ、2 回目のリターンで改行）

### ドキュメント
- `.github/copilot-instructions.md`（`GEMINI.md`）の設計不変条件に WebKit の IME 判定ルールを追記

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- Playwright E2E テスト: `02-markdown.spec.js`・`04-table.spec.js`・`05-shortcuts.spec.js` 計84件通過（WebKit / Chromium 両イベント順序での IME 変換確定 Enter 回帰テストを追加）

## [v2.0.3] - 2026.12.16
### 修正
- タスクリストのチェックボックスと文字の高さズレ、および改行時のキャレット非表示・左飛びを根本修正
  - チェックボックスを Notion 風カスタムスタイル（`appearance: none` + `font-size: inherit`）に変更し、macOS WebKit でも本文 1 行目の中央（`16px × 16px`）に一致するよう改善（ダークモード対応）
  - `.task-list-item` の `display: flex` を廃止して標準ブロック＋絶対配置チェックボックスへ変更し、改行直後に WebKit でキャレットが消える問題やインライン装飾（太字等）の前後に隙間が空く問題を解消
  - 改行・自動変換・ツールバー挿入時の空タスク項目のキャレット確保をゼロ幅スペース（`\u200B`）へ統一し、先頭スペース混入を解消
- 空行を含むタスクリスト（Loose List）やネストタスクリストを保存・再読み込みするとチェックボックスが消失・コードブロック化する不具合を根本修正
  - タスクリスト DOM を単一の正規形へ揃える `normalizeTaskListDom()` を新設し、読込・保存・タブ復元・ペースト／ドロップの全経路へ適用
  - Turndown のタスクリスト変換から独自の `depth` インデント計算を廃止し、標準の再帰インデント方式へ統一

### ドキュメント
- `.github/copilot-instructions.md`（`GEMINI.md`）に再発防止のための設計不変条件 4 ルールを追記

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- Playwright E2E テスト: `08-roundtrip.spec.js`・`02-markdown.spec.js` 計98件通過（チェックボックス高さ・改行キャレット位置・3回連続ラウンドトリップ不変性テストを追加）

## [v2.0.2] - 2026.12.16
### 修正
- 保存時の画像パス・Base64 画像変換（`resolveImagesForSave()`）にコードブロック／インラインコード保護を適用し、置換を関数渡しに統一することで `$` 記号の特殊展開とコードブロック内誤書き換えを防止
- ブロック自動変換（`handleBlockAutoConversion()`）にも共通の保護領域判定（`isInsideProtectedBlock()`）を適用

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- Playwright E2E テスト: `08-roundtrip.spec.js`・`02-markdown.spec.js` 計96件通過（`resolveImagesForSave()` のコード保護・`$` 保持テストを追加）

## [v2.0.1] - 2026.12.15
### 修正
- コードブロックおよびインラインコード内の `$` 記号（PowerShell 変数など）が数式として誤変換され、`$` が消失・破損する不具合を根本修正
  - 数式パースを `marked` のカスタム拡張（`configureMarkedMathExtension()`）へ移行し、コードブロック・インラインコード・エスケープを構文解析段階で自動除外
  - `renderMathBlocks()` のテキストノード正規表現スキャンを廃止し、`data-math` 付きコンテナのみを KaTeX 描画するよう改善
- Markdown 読み込み／保存時の正規表現前処理がコードブロック内部を書き換えてしまう問題を根本対策
  - コードブロック保護ヘルパー `transformOutsideCodeBlocks()` と統一前処理 `preprocessMarkdownForMarked()` を導入し、タスクリスト正規化・インデント `-` 補正・Notion テーブル前処理・TOC 正規化・テーブル区切り正規化・相対画像/CSV リンク解決を保護下で一元実行
  - `fileManager.js` / `sessionRecovery.js` / `main.js` に分散していた重複前処理を整理し、DOM 保護領域判定（`isInsideProtectedBlock()`）を共通化

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- Playwright E2E テスト: 276件通過、1件スキップ
  - `test/playwright/08-roundtrip.spec.js`: PowerShell コードブロック・インラインコード内の `$` 保持およびコードブロック内 Markdown 記法の不変性回帰テストを追加（64件通過）

## [v2.0.0] - 2026.12.11
### 追加
- 最近開いたファイル履歴 & クイックオープン機能を追加
  - 開いた／保存したファイルを最大30件まで `AppLocalData`（`recent-files.json`）へ永続化し、ツールバーボタンまたは `Cmd/Ctrl+Shift+O` で素早く絞り込み・再オープン可能
  - スペース区切りAND検索、キーボード選択（`↑↓` / `Enter` / `Esc`）、開いているタブのバッジ表示、個別削除・一括クリア、欠損ファイルの自動除外に対応
- 外部変更の検知と再読み込み通知を追加
  - Rust側にファイル更新時刻取得コマンド `get_file_mtime` を追加し、ウィンドウフォーカス復帰・タブ切替・定期ポーリングで外部更新や削除を検知
  - 非ブロッキングな通知バナーを表示し、未保存編集がある場合の警告表示や「無視」による同一更新の再通知抑止に対応
- セッション復元 & 自動バックアップ（クラッシュリカバリ）を追加
  - 開いているタブ一覧と未保存の下書きを `AppLocalData` 配下（`recovery/session.json`, `recovery/drafts/`）へ自動退避し、次回起動時に自動復元
  - 保存時・タブクローズ時・破棄終了時には不要な下書きを自動クリーンアップ
- Rust側に `AppLocalData` 向けの安全なファイル読み書き・削除コマンド（`read_app_data_file` / `write_app_data_file` / `delete_app_data_file`）を追加
- コールアウト / アラート（GFM アラート構文: `> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`）に対応
  - アイコン・色付き枠でレンダリングし、ヘッダーのドロップダウンから種別変更・削除が可能
  - ツールバーボタンからの挿入、引用内での `[!NOTE] ` 入力による自動変換、および Markdown ラウンドトリップに対応
- YAML Frontmatter（ファイル先頭の `--- ... ---` メタデータブロック）の保持・編集に対応
  - 折りたたみ可能な専用ヘッダーと等幅テキストエリアで表示・編集でき、インデントや改行を崩さずラウンドトリップ保持
  - ツールバーボタンからの挿入・編集、および既存トグル（`<details>`）との共存に対応
- アウトライン（見出しナビゲーション）サイドバーを追加
  - ツールバーボタンまたは `Cmd/Ctrl+Shift+L` で開閉でき、H1〜H6 の見出しクリックジャンプ・スクロール追従ハイライト・編集時の自動更新に対応
- スラッシュコマンド（`/` メニュー）を追加
  - 行頭や空白直後に `/` を入力するとキャレット位置にコマンドパレットを表示し、見出し・テーブル・コールアウト・トグル・コードブロック・Mermaid・目次・Frontmatter・日時などをキーワード絞り込みで挿入可能
- WYSIWYG ↔ Markdown ソース切替モードを追加
  - ツールバーボタン・ステータスバーのモード表示・`Cmd/Ctrl+/` で即座に切替可能
  - ソースモード中の直接保存（`Cmd/Ctrl+S`）、文字数・行数カウント、タブ切替時の同期に対応
- ダークモード / テーマ切替（ライト / ダーク / システム連動）を追加
  - ツールバーのテーマボタンでサイクル切替でき、設定を永続化（オフライン完結のコードハイライト配色を含む）

### テスト
- `npm run test:lint`: CSS-JS整合性チェック通過
- `cargo check --manifest-path src-tauri/Cargo.toml`: コンパイルチェック通過
- Playwright E2E テスト: 268件通過、1件スキップ（新規29件追加）
  - `test/playwright/15-recent-files.spec.js`（6件）
  - `test/playwright/16-external-change.spec.js`（5件）
  - `test/playwright/17-session-recovery.spec.js`（4件）
  - `test/playwright/18-callout-frontmatter.spec.js`（8件）
  - `test/playwright/19-ux-enhancements.spec.js`（6件）
  - `test/playwright/08-roundtrip.spec.js`（60件）

## [v1.3.2] - 2026.11.07
### 修正
- エディタ先頭へのHTML表・TSV表の貼り付け時にも、先頭の編集用段落を維持

### テスト
- `test/playwright/04-table.spec.js`に、HTML表・TSV表の先頭貼り付け時に編集用段落が残ることを確認するテストを追加（37件通過）

## [v1.3.1] - 2026.11.07
### セキュリティ
- Mermaidを11.16.1、KaTeXを0.18.2へ更新し、報告済み脆弱性に対応
  - CVSS v4.0: Mermaidのprototype pollutionは6.5（Medium）、CSS injectionは各5.3（Medium）、KaTeXの継承設定問題は2.1（Low）
- KaTeXの数式描画で`trust: false`を明示し、描画結果をDOMPurifyでサニタイズ
- CIで使用するNode.jsを更新し、CVE-2026-111497などのセキュリティ修正を適用（CVE-2026-111497: CVSS v3.1 9.8 / v4.0 9.2）

## [v1.3.0] - 2026.09.26
### 更新
- Tauriをv1.6からv2.11.6へ移行
- JavaScript APIとCLIをv2系へ更新し、dialog / fs / openerプラグインとcapability権限を追加
- macOS、Windows、Linuxのドラッグ&ドロップとファイル操作をTauri v2 APIに対応
- Linux CIをUbuntu 24.04 / WebKitGTK 4.1へ更新

### 修正
- 保存時に`plugin dialog not found`となる問題を修正し、Rust側でTauriプラグインを登録

### テスト
- `npm ci --ignore-scripts`
- `npm run test:lint`
- `cargo check --manifest-path src-tauri/Cargo.toml`
- `npx tauri build --no-bundle`
- Playwright E2E: 235件通過、1件スキップ（並列実行で不安定だった1件は単独再実行で通過）

## [v1.2.2] - 2026.09.26
### 改善
- GitHub Releaseのダウンロード表に、配布ファイル名とSHA-256チェックサムを表示
- 全ビルド完了後に添付ファイルからチェックサムを算出し、リリースノートを更新

### CI
- v1.2.2のリリースビルドをGitHub Actionsで実行

## [v1.2.0] - 2026.09.05
### 変更
- 検索・置換で書式境界やコードハイライトのトークン境界をまたぐ文字列に対応
- 単語単位検索オプションと選択範囲内検索オプションを削除
- 正規表現モードで円記号（U+00A5）をバックスラッシュとして扱うよう改善

### テスト
- `test/playwright/14-find-dialog.spec.js`
- 既存 E2E テスト264件が全件通過

## [v1.1.4] - 2026.09.01
### 修正
- 検索ダイアログの単語単位検索オプションを削除
- 検索ダイアログの選択範囲内検索オプションを削除
- テーブルセルへ複数セル分のTSVまたはHTMLテーブルを貼り付けた後、貼り付け先の範囲を既存の矩形選択として選択状態にするよう修正
- 貼り付け後の矩形選択をCmd/Ctrl+Cで再コピーでき、既存の選択解除操作を維持
- 単一セルへの通常テキスト貼り付けでは矩形選択を開始せず、キャレット貼り付けを維持
- Windows WebView2でネイティブ選択Rangeを取得できない貼り付けでも、イベント対象セルから貼り付け先を判定して矩形選択を維持するよう修正
- テーブルの自動変換処理後に貼り付け先のセルを再取得して矩形選択を設定し、DOM更新後も選択表示が失われないよう修正

### テスト
- `test/playwright/04-table.spec.js`に、矩形選択コピー後の貼り付け先再選択・再コピー、および単一セル貼り付けでの非選択を検証する回帰テストを追加
- ネイティブ選択Rangeが空のWindows相当状態で、貼り付け先範囲の選択と再コピーを検証する回帰テストを追加
- `npm run test:e2e -- test/playwright/04-table.spec.js`
- テーブル操作テスト35件が全件通過

## [v1.1.3] - 2026.09.01
### 修正
- テーブルセル内のマウスドラッグで、同一セル内ではブラウザ標準のテキスト選択を維持し、別セルへドラッグした場合のみ矩形選択を開始するよう改善
- 複数セルをコピーしたTSV/HTMLテーブルを、貼り付け先の左上セルだけを指定して貼り付けられるよう改善
  - 貼り付け範囲が表の右端または下端を越える場合は、必要な列と行を自動追加
- 表外にキャレットがある状態でEnterを押しても、直近に編集した表セルへ誤って改行を挿入しないよう修正
- 表セル内の左右矢印キーによるセル移動を、キャレットがセル先頭または末尾にある場合だけに限定

### テスト
- `test/playwright/04-table.spec.js`に、単一セル内のテキスト選択、矩形選択の貼り付け範囲拡張、表外Enter、左右矢印キーの境界移動に関する回帰テストを追加
- `npm run test:e2e -- test/playwright/04-table.spec.js`
- テーブル操作テスト32件が全件通過

## [v1.1.2] - 2026.08.27
### リリース
- v1.1.1のリリース状態を引き継ぎ、バージョン番号をv1.1.2へ更新

## [v1.1.1] - 2026.08.25
### 修正
- Windows環境で、テーブルの複数セルを矩形選択してコピーした際に、コピーが機能しない場合がある問題を修正
  - ネイティブ選択Rangeを持たない矩形選択では、WebView2の`copy`イベントが`#editor`へ届かない場合があるため、documentのキャプチャ段階でも処理
  - Cmd/Ctrl+C時にClipboard APIへTSVを直接書き込む補助経路を追加

### テスト
- `test/playwright/04-table.spec.js`に、copyイベントがeditor外へ届くWindows相当の回帰テストを追加
- `npm run test:e2e -- test/playwright/04-table.spec.js`
- テーブル操作テスト28件が全件通過

## [v1.1.0] - 2026-08-23
### 保留
- テーブルの左端セルで内容をBackspaceで空にした後、日本語（例:「あ」）を入力してEnterを押すと、テーブルに余分なセルが生成されて崩れる場合がある問題を確認
  - 英字入力（例:「a」）では再現しにくく、日本語IMEや左端セル固有の編集経路が関係している可能性がある
  - 既存の表構造保護およびIME関連の対策を追加したが、実環境で解消を確認できていないため、対応を保留
  - 「あ」入力後の右矢印では再現せず、Enterでのみ再現することを確認
  - Enterの`keydown` / `beforeinput`、異常なRange、ブラウザ標準の表編集動作などを調査したが、実環境での再現原因を特定できず、対応を保留
  - Windows実機では、左端セルをBackspaceで空にして日本語入力後にEnterを押す操作を確認したが再現せず、Windows環境では正常に表構造が維持された

### 改善
- テーブルのセル操作を拡張
  - マウスドラッグによる連続セルの矩形選択に対応
  - 選択範囲をTSV/HTMLテーブルとしてコピーし、選択範囲へ貼り付けできるよう改善
  - Tab/Shift+Tabおよび矢印キーによるセル移動と、移動先セルの編集に対応
  - 行末への貼り付け時に必要な行を自動追加
  - 既存の列選択・行ドラッグ操作と矩形選択を分離
  - 矩形選択中にブラウザ標準の文字選択帯が表示されないよう改善
- 表セル内の編集安定性を改善
  - EnterおよびIME確定時の既定動作を抑止し、Rangeが表境界をまたぐ場合はセル内へ補正
  - 表セル内のCmd/Ctrl+Aをセル内容の選択に限定
  - 行末Tab処理におけるテーブル行生成の引数不整合を修正

### テーブル操作のテスト
- `test/playwright/04-table.spec.js` に矩形選択、TSVコピー/貼り付け、セル移動、選択帯抑止、IME入力後Enterの回帰テストを追加
- `npm run test:e2e -- test/playwright/04-table.spec.js`
- テーブル操作テスト26件が全件通過

### 検索・置換
- VS Code風の検索・置換機能を拡張
  - 検索結果の前後移動と一致件数表示に対応
  - 大文字・小文字の区別、単語単位、正規表現、選択範囲内検索のオプションを追加
  - 1件置換とすべて置換に対応
  - 正規表現のキャプチャグループ（`$1`、`$2`など）を使った置換に対応
  - 置換履歴を保持し、次回以降の置換入力で再利用できるよう改善

### テスト
- `test/playwright/14-find-dialog.spec.js` に検索オプション、前へ移動、キャプチャグループ置換のテストを追加
- `npm run test:e2e -- test/playwright/14-find-dialog.spec.js`
- 検索・置換テスト24件が全件通過

### 未対応
- `Alt+Enter`による全一致箇所への複数カーソル追加
- `Ctrl/Cmd+D`、`Ctrl/Cmd+K Ctrl/Cmd+D`、`Ctrl/Cmd+Shift+L`による複数カーソル操作

## [v1.0.23] - 2026-08-13
### 修正
- Windows環境で、コードブロックの `Copy` / `Copy #` / `↵ Wrap` ボタンが表示されていても操作できなくなる場合がある問題を修正
  - `innerHTML` 復元で再生成された既存ツールバー要素にもイベントハンドラを再バインドするよう改善
  - 既存ボタンへの二重バインドを防止しつつ、復元後の操作性を維持

### テスト
- `npm run test:e2e -- test/playwright/02-markdown.spec.js`
- `test/playwright/02-markdown.spec.js` に、`innerHTML` 再構築後も Copy/Wrap が動作する回帰テストを追加

## [v1.0.22] - 2026-08-02
### 修正
- Windows のコードブロック内で Enter を押した際、カーソルが押下位置へ戻る問題を修正
  - コードブロック内の改行挿入をテキスト直接更新に切り替え、次の行の先頭へカーソルを維持するよう改善
  - 回帰テストを追加し、コードブロック内 Enter の挙動を検証

## [v1.0.21] - 2026-07-26
### 修正
  - Windows は `tauri-action` ではなく `npx tauri build --bundles none` でビルド
  - Linux は従来どおり `tauri-action` で `.deb` を生成

## [v1.0.20] - 2026-07-25
  - macOS / Windows の installer を作成しないよう変更
  - Linux / Chromebook (x86_64) の portable file を作成しないよう変更
  - macOS / Windows の portable file は継続
- image viewer の操作性を改善
  - ズームコントロール（拡大・縮小・リセット）を追加
  - マウスホイールとキーボード（`+` / `-` / `0` / `Esc`）での操作を追加
  - スクロール可能な表示領域とツールバーを導入し、画像閲覧時の操作性を向上

## [v1.0.19] - 2026-07-24
### 修正
- Windows環境で、Mermaid記法の図を貼り付け/挿入した際にラベル文字が表示されない問題を修正
  - Mermaid初期化で `flowchart.htmlLabels` を無効化し、`foreignObject` 依存のラベル描画を回避
  - SVGサニタイズ後でも文字ラベルが保持される描画方式へ統一

### 検証メモ
- テーブルセル内でEnterキー押下時の表崩れ事象について、以下の配布物で追加確認を実施
  - Windows版配布物: 再現せず
  - macOS版配布物（`SuMark-portable-macos-v1.0.19.zip`）: 再現せず
  - そのため、v1.0.19配布物においては本事象は未再現

### 影響範囲
- `src/modules/mermaidManager.js` の Mermaid 初期化処理（`renderMermaidBlocks`）


## [v1.0.18] - 2026-07-02
### 修正
- Windows環境で、コードブロック内へSQLを貼り付けた際にコードブロック構造が壊れる問題を修正
  - 貼り付けテキストの改行を `CRLF/CR -> LF` に正規化
  - `execCommand('insertLineBreak')` 依存をやめ、`textContent` 直接更新へ変更
  - コードブロック判定の起点を `anchorNode` から `startContainer` に変更し、選択方向による判定揺れを抑制

### 影響範囲
- `src/main.js` のコードブロック内ペースト処理（`handlePaste`）

## [v1.0.17] - 2026-06-19
### 修正
- 表セル内に HTML テーブルまたは TSV（表形式）を貼り付けた場合、入れ子テーブルを作らず外側テーブル直後へ退避挿入するよう修正
- 上記退避挿入時に、ユーザーへ理由をトースト通知するよう改善

### 影響範囲
- `src/main.js` のペースト処理（`handlePaste`）

## [v1.0.16] - 2026-06-17
### 修正
- Markdown読み込み時に、テーブル内の完全な空セル（`td` / `th`）へ `&nbsp;` を補完し、最終行が空のテーブルで行高が潰れる問題を修正
- Tauri の CSP をローカル運用向けに見直し、`connect-src` に `https://tauri.localhost` を追加

### テスト
- `test/playwright/04-table.spec.js` に「空の最終行を含むテーブルが潰れない」回帰テストを追加

## [v1.0.15] - 2026-06-11
### セキュリティ
- Mermaid SVG を `DOMPurify.sanitize()` でサニタイズするよう修正（XSS対策）
- `isWebUrl()` のスキーム許可を `https?://` と `mailto:` のみに限定（`javascript:` などの危険スキームを除外）
- PDF エクスポート時の hljs テーマ CSS を CDN（jsdelivr.net）からローカルバンドル済みファイル（`vendor/atom-one-light.min.css`）に切替え（サプライチェーン攻撃・オフライン問題の解消）

## [v1.0.14] - 2026-06-11
### 修正
- GitHub Actions の `actions/setup-node` を `v4` から `v5` へ更新
- Node.js 20 非推奨警告（ランナー側で Node 24 へ強制移行される警告）への対応

## [v1.0.13] - 2026-06-11
### 修正
- dev依存の脆弱性対応として `jest` を `30.4.2`、`jsdom` を `29.1.1` に更新
- `package-lock.json` を再生成し、`npm audit` で脆弱性 0 件を確認

### CI / セキュリティ
- GitHub Actions の Node/npm を固定（Node `24.11.1`、npm `11.16.0`）
- `.npmrc` にサプライチェーン対策設定を追加（`ignore-scripts=true`, `min-release-age=7`, `audit=true`）
- CI の依存インストールを `npm ci --ignore-scripts` に統一し、本番依存の監査ステップを追加

## [v1.0.10] - 2026-06-09
### 修正
- 事前作成ファイルを開いた際に、コードブロックの Wrap ボタンで改行が効かない場合がある問題を修正
  - `pre` / `code` 間で `wrap-enabled` と `data-wrap` を同期するよう改善
  - 旧データ形式（`pre[data-wrap]`）でも折り返し状態を復元できるよう互換処理を追加
  - 折り返しCSSを強化し、長い行でも改行されやすいよう `min-width: 0` と `overflow-wrap: anywhere` を適用

### テスト
- `npx playwright test test/playwright/02-markdown.spec.js`
- `test/playwright/02-markdown.spec.js` に `pre[data-wrap]` 互換ケースの回帰テストを追加

## [v1.0.9] - 2026-06-03
### 修正
- タブの未保存判定を共通化し、タブ×クローズ確認とアプリ終了確認で同一の補正ロジックを使うよう改善
  - `ensureTabUnsavedState()` を導入し、`closeTab()` / `getUnsavedTabs()` / `hasUnsavedTabs()` の判定経路を統一
- Mermaid の非同期再描画後に未変更タブの保存基準HTMLを再同期し、終了時のみ保存確認が出る誤判定を修正
  - `renderMermaidBlocks()` 完了時に `syncActiveTabContentIfPristine()` を呼び出すよう変更

### テスト
- `npm run test:e2e -- test/playwright/06-tabs.spec.js`
- `npm run test:e2e -- test/playwright/11-editor-extras.spec.js`

## [v1.0.5] - 2026-05-21
### 修正
- 画像貼り付け時に`pasteImageFile`が未定義となり、JSエラーで画像貼り付けに失敗する問題を修正
  - `imageManager.js`の`pasteImageFile()`実装を復元し、`FileReader`で画像をbase64化してエディターへ挿入できるよう修正
  - `pasteImageFile()`をグローバル公開し、`main.js`のペースト処理から確実に参照できるよう改善
- Markdown内のコードフェンス・インラインコード中に書かれた画像記法まで相対画像変換してしまう問題を修正
  - `resolveRelativeImages()`でコード範囲を検出し、コード例中の`![...](...)`や`<img ...>`を変換対象から除外

## [v1.0.4] - 2026-05-18
### 改善
- 複数モジュール（18 ファイル）の英語コメントを日本語に統一し、コメント品質を向上
  - `exportManager.js`、`markdown.js`、`undoRedo.js`、`tableManager.js`、`nodeUtils.js`、`imageManager.js`、`toolbarActions.js`、`keyboard.js`、`toggleBlock.js`、`mermaidManager.js`、`mathRender.js`、`tabManager.js`、`codeHighlight.js`、`pasteUtils.js`、`editorZoom.js`、`autoConvert.js`、`tocManager.js`、`main.js`
  - 各モジュールの実装内容・制約・依存関係に関する説明をすべて日本語化
- コメント品質ガイドライン（`docs/COMMENT_POLICY.md`）を新規作成し、今後のコメント統一ルールを定義
- ドキュメント（`docs/README.md`）を更新し、最新の実装状況を反映

## [v1.0.3] - 2026-05-17
### 修正
- 複数ファイル D&D 時に未編集タブへ誤って「更新あり」マーク（●）が付く問題を修正
  - `setMarkdown()` / `switchTab()` のプログラム的 editor 更新中は `onEditorInput()` が dirty 判定を行わないよう制御フラグ（`isProgrammaticEditorUpdate`）を導入
  - タブ復元後の後処理（コードブロックハイライト、TOC 再構築など）が完了した最終 DOM を未変更タブの基準 `content` に同期するよう修正
  - 画像の読み込み失敗時に `markModified()` を呼んでいた箇所を除去し、表示置換後の最終 DOM を未変更タブの `content` に同期するよう変更（`imageManager.js`）
- Mermaid 挿入ダイアログで、カーソル位置ではなく文末に挿入される問題を修正
- 画像挿入ダイアログで、選択した画像がエディタへ挿入されない問題を修正
- タブ切り替え後に Mermaid 図の表示が消えたり、保存後の再オープンで Mermaid の中身が失われる問題を修正
  - タブ復元後に Mermaid の描画済みフラグを再評価し、SVG 実体が無い場合は再描画するよう改善
  - `data-mermaid-source` が欠けた場合でも、`code.language-mermaid` の内容から Mermaid ソースを復元して表示・保存できるよう修正
  - タブ復元時の通常コードハイライトから Mermaid コードブロックを除外し、Mermaid 図が優先して再表示されるよう修正
- タブ系 Playwright テストに再発防止テストを 2 件追加
  - 「タブ復元後の後処理だけでは更新マークが付かない」
  - 「画像読み込み失敗は更新マークを付けない」
- 複数モジュールの英語コメントを日本語化し、コメント品質を統一

## [v1.0.3] - 2026-05-16
### 修正
- Markdown の内部リンク（[text](#見出し)）をクリックして見出しへジャンプできるよう対応
- 全角混在の目次記法（例：1．［項目］（#見出し））を標準的なMarkdown形式へ正規化して処理
- 見出しIDの自動補完により、一般的なリンク記法をサポート
- 内部リンク（# / ＃）が未解決の場合、ローカルファイル解決に進まず「ページ内リンクとして未解決」で停止するよう修正
- 内部リンクと見出しの対応付けを、同一の正規化ルール（大小文字・空白・記号の吸収）で判定するよう改善

## [v1.0.2] - 2026-05-16
### 修正
- 複数ファイル D&D 時にコードブロックヘッダーが崩れる問題を修正
- DOMPurify のサニタイズ設定で `<select>`, `<option>`, `<button>` タグと属性を許可するよう修正
- タブ復元時に code block toolbar が削除されてしまう問題を解決

### テスト
- GitHub Actions でマルチプラットフォーム（macOS・Windows・Linux）ビルドを実行
- Windows 環境での複数ファイル D&D シナリオを検証予定

## [v1.0.1] - 2026-05-15
### 修正
- コードブロックのヘッダーがタスクリスト内で崩れる問題を修正
- タスクリスト内のコードブロック配置を回帰テストで検証するよう改善

### 変更
- 再発防止の方針を README に追記

## [v0.9.9] - 2026-05-06
### リリース
- アプリを `v0.9.9` にバージョンアップ
- macOS での Markdown ファイル起動引数受け取りの動作確認を実施

## [v0.9.8] - 2026-04-23
### 修正
- リリース準備: バージョン番号を 0.9.8 に更新
- `setMarkdown()` で Notion エクスポート形式の複数行テーブルセルと表示数式を正規化
- 行頭 `$` から始まり `$$` で終わるブロック数式を正しくレンダリングできるよう修正
- `renderMathBlocks()` の数式パースと DOM 置換処理を安定化
- 編集不可要素内の `button`, `select`, `input`, `textarea` クリック時に誤検知しないよう改善
- Markdown ファイル読み込みフローを改善し、タブ作成後に `setMarkdown()` で表示を更新するよう変更

### テスト
- `test/playwright/02-markdown.spec.js` に表示数式の回帰テストを追加

## [v0.9.7] - 2026-04-23
### 修正
- タスクリスト項目内のコードブロックで、Enter キー入力時にコードブロックの内容が消えてツールバーのラベルがテキストとして表示される問題を修正（`keyboard.js` の Enter 分割処理で DOM 構造を保持するよう変更）
- タスクリスト項目内のコードブロックレイアウトが崩れる問題を修正（`markdown.css` の flex レイアウト調整）
- Turndown 変換ルールにコードブロック UI 要素（折返しボタン・言語セレクタ）の除外フィルターを追加
- `src/vendor/highlight.min.js` が誤った内容（73 バイトのエラーメッセージ）になっていた問題を修正（Highlight.js 11.11.1 を正しく復元）

### テスト
- bash コードブロックのシンタックスハイライト回帰テストを追加
- Windows PC で動作確認済み

## [v0.9.6] - 2026-04-23
### 修正
- ドキュメント幅が固定されている問題を修正（`#editor` の `max-width: 900px` を解除し、ウィンドウ幅に追従するよう変更）
- 行末スペース入力時に文字が消える問題を修正（`normalizeMarkdownPrefix()` の空白正規化を先頭部分のみに限定し、末尾スペースが削除されないよう修正）
- コードブロック内でのインライン自動変換（Markdown記法）をスキップするよう修正
- コードブロックツールバーのボタン（コピー・行番号・折返し）が正しく表示されない問題を修正（ツールバーを `pre` 内部からpre直前の独立要素に移動）

### テスト
- E2E テスト 97 個全てパス確認（01-basic・02-markdown・04-table・08-roundtrip）
- スペース入力回帰テスト追加: `test/playwright/13-space-input.spec.js`

## [v0.9.5] - 2026-04-22
### 変更
- **ベンダーライブラリを最新バージョンに更新**
  - marked: 11.1.1 → 18.0.2 (CommonMark 準拠強化、HTML 生成の安定性向上)
  - highlight.js: 11.9.0 → 11.11.1 (Rust 文法リグレッション修正)
  - DOMPurify: 3.0.6 → 3.4.1 (XSS テストハーネス強化、セキュリティ改善)
  - Mermaid: 10.9.5 → 11.14.0 (図表レンダリング改善、エッジケース対応)
  - KaTeX: 0.16.11 → 0.16.45 (数式レンダリング改善、フォント処理最適化)

### テスト
- E2E テスト 41 個全てパス確認（基本操作・Markdown 変換・テーブル・高度な機能）
- 更新ライブラリとの互換性検証完了（marked 18.0.2 の大型アップデート、Mermaid 11.x での動作確認）

## [v0.9.4] - 2026-04-15
### 修正
- 行末スペース入力時に文字が消える問題を修正（`normalizeMarkdownPrefix()` で末尾のノーブレークスペースが削除されていた問題）
- `handleBlockAutoConversion()` の正規化反映条件を調整し、空白種別差分（通常スペース/NBSP/全角スペース）のみでは `textContent` を再代入しないよう修正
- エディター本文の横幅制限を解除し、ウィンドウ幅に追従するよう修正（`#editor` の `max-width: 900px` を解除）
- 改行時の段落間隔を調整（`.markdown-body p` の `margin-bottom` を `16px` から `10px` に変更）

### テスト
- スペース入力回帰テストを追加: `test/playwright/13-space-input.spec.js`（「文字列入力→Space→末尾スペース保持」を検証）

## [v0.9.3] - 2026-03-26
### 修正
- コードブロックで「Copy」「Copy #」「↵ Wrap」ボタンが表示されない場合がある問題を修正
- `setupCodeCopyButtons` / `addCopyButtonsToCodeBlocks` / `setupCodeWrapButton` の順序を安定化

## [v0.9.1] - 2026-03-18
### 修正
- リリース準備: バージョン番号を 0.9.1 に更新

## [v0.9.0] - 2026-03-16
### 追加
- 置換機能（Cmd/Ctrl+R）を追加し、検索（Cmd/Ctrl+F）と分離
- 検索機能にヒット箇所ハイライトと「次へ」移動機能を追加
- 検索/置換ダイアログをドラッグ移動可能に変更

### 修正
- 検索ダイアログ開始時の位置ギャップ（右下へ飛ぶ問題）を修正

## [v0.8.8] - 2026-03-16
### 修正
- Windows での UNC パス（\\server\share\file.md）を開くとき、パス先頭の `\\` が `\` に変換されてしまいファイルが開けない問題を修正（`normalizeFilePath` の UNC プレフィックス保護）

## [v0.8.7] - 2026-03-15
### 修正
- **Windows ドラッグ&ドロップでの画像表示問題を修正**
  - `fileDropEnabled: true` で Tauri ネイティブファイルドロップを有効化（ファイルパスが取得可能に）
  - HTML5 フォールバックハンドラに Tauri 検出ガードを追加（重複処理防止）
  - パスなしフォールバック時にユーザーへ警告メッセージを表示
- GitHub Actions の Node.js を 24 にアップグレード（v20 非推奨警告解消）
- ファイルパスの percent-encoding デコード対応（`normalizeFilePath` 改善）

## [v0.8.6] - 2026-03-14
### 修正
- **リリース版で DevTools を有効化**
  - `tauri.conf.json` に `devTools: true` を追加し、`Ctrl+Shift+I` で DevTools が開くようにした

## [v0.8.5] - 2026-03-14
### 修正
- **テーブルセル内でのキーボード移動を強化**
  - Tab/Shift+Tab でセル間移動（右端は次行先頭、左端は前行末尾）
  - 矢印キーでセル間移動（上/下は同列、左/右はセル内端で移動）

## [v0.8.4] - 2026-03-10
### 修正
- **未保存確認: アーキテクチャを完全周化**
  - `CLOSE_ALLOWED` フラグと `allow_close` コマンドを廃止
  - `CloseRequested` / `ExitRequested` は常に`prevent`+`emit`（フラグチェックなし）
  - JS 側は確認OK後に `window.__TAURI__.app.exit(0)` で直接終了（イベントハンドラをバイパス）
  - ダブル発火防止ガード `appCloseDialogShowing` を追加（Cmd+Q時に CloseRequested+ExitRequested が両方発火する場合でもダイアログが1回のみ表示）

## [v0.8.3] - 2026-03-10
### 修正
- **未保存確認: allow_close を Rust 側で直接終了する方式に統一**
  - `allow_close` Tauri コマンドに `app_handle.exit(0)` を追加（JS 側の `appWindow.close()` を削除）
  - allowlist に `window > close` 権限がなくても動作するように修正
  - `CLOSE_ALLOWED` フラグが `true` のまま残る問題を解決（Cmd+Q の再確認をスキップしてしまうバグを修正）

## [v0.8.2] - 2026-03-10
### 修正
- **未保存確認の全パス対応（根本対応）**
  - Cmd+Q: `RunEvent::ExitRequested` でインターセプト、JS に `app-close-requested` イベントを送信
  - タブX / アプリX: Tauri `dialog.confirm`（非同期ネイティブダイアログ）に統一し、WebView の innerHTML 競合問題を完全解決
  - ブラウザモード: `beforeunload` フォールバックを維持

## [v0.8.1] - 2026-03-10
### 修正
- **アプリ終了時の未保存確認ダイアログを全パスに対応**
  - タブXボタン: `confirm()` 前後にエディタ内容を保存・復元し、本文クリアバグを修正
  - アプリXボタン / Cmd+Q: Rust 側 `on_window_event` で `CloseRequested` をインターセプトし、JS にカスタムイベント `app-close-requested` を送信する方式に統一
  - `allow_close` Tauri コマンドを追加（JS 側で確認OK後に呼び出してウィンドウを閉じる）

## [v0.8.0] - 2026-03-08
### 新機能
- **Visual Regression Test (VRT) を全面改善**
  - ベースライン不要の直接ピクセル比較方式に変更（pixelmatch + pngjs 使用）
  - 29テストケース追加：基本要素、4階層ネストリスト、リッチテーブル、複合トグル、数式、複合ドキュメント等
  - 自動判定スクリプト（`scripts/analyze-vrt-diff.js`）：差分領域分析・重要度判定・レポート生成
  - npm scripts 追加：`test:vrt`, `test:vrt:full`, `test:vrt:json`, `test:vrt:analyze`

### テスト
- 全 177 E2E テスト通過（VRT 29 + 既存 148）

## [v0.7.2] - 2026-03-06
### 改良
  - `base.css`: グローバルリセット・スクロールバー・ユーティリティ
  - `editor.css`: エディタ本体（#editor）・プレースホルダー
  - `markdown.css`: .markdown-body レンダリング（見出し・リスト・コード・テーブル等）
  - `components.css`: Mermaid・TOC・画像リサイズ/ビューア・絵文字ピッカー
  - `dialogs.css`: モーダルダイアログ・テーブルコンテキストメニュー
- **ドキュメント整備**: 設計・実装ドキュメントを `docs/` フォルダに集約
  - `MODULES.md`, `CSS_SPLITTING_GUIDE.md`, `DEPENDENCY_MAP*.md`, `IMPLEMENTATION_GUIDE*.md`, `ROLLBACK_GUIDE.md` を移動
  - `docs/README.md` を新規作成（ドキュメント一覧・案内）
- **README.md 更新**: プロジェクト構造セクションを最新のモジュール構成・CSS分割に対応
- **CSS-JS検証スクリプト更新**: `src/styles/` ディレクトリ対応に修正
- 全 176 E2E テスト通過（1 skipped）

- **Week 7-8 モジュール分割 Phase 4 を完了**
  - `src/modules/toolbarActions.js`: ツールバー操作・モーダル・日付挿入・絵文字ピッカーを分離
  - `src/modules/fileManager.js`: 新規/開く/保存/画像解決のファイル操作を分離
  - `src/modules/exportManager.js`: PDF（HTML経由）エクスポート処理を分離
  - `src/index.html`: モジュール読み込み順を更新
  - main.js サイズ削減: 4,579 → 3,042 行（1,537 行削減、約 34%）

### 修正
- ネストしたリスト末尾の単独 `-` を含むMarkdown読込時に、最終行が Setext 見出し解釈で `h2` 相当表示になる不具合を修正
  - `setMarkdown()` / ドラッグ&ドロップ読込 / ペースト変換で、インデント付き単独 `-` を安全に正規化
- 回帰テストを追加: `test/playwright/02-markdown.spec.js`

### テスト
- 全 147 E2E テスト通過（1 skipped）

## [v0.7.0] - 2026-03-05
### 改良
- **Week 5-6 モジュール分割 Phase 3 を完了**
  - `src/modules/tableManager.js`: テーブル挿入、コンテキストメニュー、行列操作、CSV変換（9関数、389行）
  - `src/modules/imageManager.js`: 画像貼り付け、リサイズ、エラー処理、拡大ビュー、ファイル保存（11関数、484行）
  - main.js サイズ削減: 5,528 → 4,577 行（952行削減、約17%）
- タスクリストのカーソル位置修正：`[] ` 入力時にチェックボックスの右側に正しく表示されるよう改善
- 全 147 E2E テスト通過

## [v0.6.4] - 2026-03-05
### 改良
- **Week 1-2 緊急対応の実装**
  - 重複ファイル削除：`mermaidManager 2.js`, `tocManager 2.js`, `toggleBlock 2.js` を削除
  - E2E テスト安定化：`resetGlobalState()` 関数を追加し、グローバル状態を確実にリセット（複数テスト連続実行時のメモリリーク防止）
  - utils.js の充実：共通ユーティリティ関数を追加（debounce, throttle, normalizeFilePath, resolveRelativePath, deepClone 等 10 関数）
- 全 147 E2E テスト通過

## [v0.6.3] - 2026-03-03
### 修正
- 目次（TOC）の保存・再読み込み時のリンク機能を修正
  - `reconstructTocContainers()`: Markdown保存→再読み込み時に失われた `.toc-container` 構造を復元
  - `restoreTocHeadingIds()`: 目次リンクから見出しIDを復元
  - 保存後にファイルを開き直しても目次からのジャンプが正常に機能
- `setMarkdown()` と `switchTab()` の両方で TOC 復元処理を実行

## [v0.6.2] - 2026-03-02
### 改良
- main.js のモジュール分割 Phase 2 を完了（6297 → 5397 行、-900 行）
  - `src/mermaidManager.js`: Mermaid 図表管理（showMermaidInsertDialog, renderMermaidBlocks, editMermaidBlock 等 9 関数）
  - `src/tocManager.js`: 目次生成・管理（setupTocDeleteButtons, insertTOC）
  - `src/toggleBlock.js`: トグルブロック管理（insertToggle, unwrapToggle, setupToggleBlocks 等 5 関数）
- Phase 1 との合計削減: 6931 行 → 5397 行、-1534 行（約22%削減）
- 全 147 E2E テスト通過

## [v0.6.1] - 2026-03-02
### 修正
- CI の package-lock.json 同期問題を修正

## [v0.6.0] - 2026-03-02
### 改良
- main.js のモジュール分割 Phase 1 を完了（6931 → 6297 行、-634 行）
  - `src/utils.js`: 共有ユーティリティ（escapeHtml）
  - `src/nodeUtils.js`: DOM ノード操作（saveSelection, restoreSelection 等 6 関数）
  - `src/pasteUtils.js`: ペースト処理（tsvToHtmlTable, parseHtmlTable 等 5 関数）
  - `src/codeHighlight.js`: コードブロックハイライト（highlightCodeBlock 等 7 関数 + codeHighlightTimer）
  - `src/mathRender.js`: KaTeX 数式レンダリング（renderMathBlocks）
- 全 147 E2E テスト通過を各ステップで確認済み

## [v0.5.6] - 2026-03-02
### 修正
- E2Eテストの表示数式（`$$...$$`）検証を実装仕様に合わせて修正
  - `test/playwright/02-markdown.spec.js` の対象セレクタを `.math-inline` から `.math-display` に変更

### テスト
- `npx playwright test -g "ディスプレイ数式"` を実行し、対象ケースの通過を確認
- `npx playwright test test/playwright/02-markdown.spec.js` を実行し、19件全通過を確認

## [v0.5.5] - 2026-03-01
### 改良
- npm依存関係を整理・統一
  - WDIO/WebdriverIO関連パッケージをすべてv9系（^9.24.0）で統一
  - peer dependencyの競合を解消
- package-lock.jsonの同期を修正
  - turndown, turndown-plugin-gfm, @mixmark-io/dominoを明示的に依存に追加
  - npm ciのエラーを解消

## [v0.5.4] - 2026-03-01
### 修正
- タスクリストのチェック状態が保存されない不具合を修正
  - `getMarkdown()` で DOM プロパティ `checked` を HTML 属性に同期
  - Turndown ルールでプロパティと属性の両方をチェック
  - チェックボックスのクリックが Markdown 変換に正しく反映されるように修正
- タスクリストの保存・再オープン時の重複を修正
  - Turndown のカスタムルール `taskListCheckbox` を GFM プラグインの**後に**追加
  - 後から追加されたルールが優先されるため、カスタムルールが正しく機能するように修正
  - チェック済みタスクを保存して再オープンしても箇条書きと重複しない
- テキストなしのタスクリスト (`- [x]`) が保存後に箇条書きになる不具合を修正
  - GFM 仕様では `[x]` の後にスペースが必要（`- [x] `）
  - Turndown: 空のタスク項目に NBSP を使用して有効な形式を保持
  - `setMarkdown()` / `openFileFromPath()` / ペーストで正規化を追加
- タスクリストのテキスト・チェックボックスの上下センタリング・位置調整（v0.5.4）
  - CSSで`.task-list-item`のflex化・テキストの上寄せ・チェックボックスの中央揃え

### テスト
- タスクリストのインタラクティブなチェック状態テストを追加 (+5 tests)
  - チェックボックスのクリックが Markdown に反映される
  - チェック済みタスクのチェックを外すと Markdown に反映される
  - チェック済みタスクを保存して再オープンしても重複しない
  - テキストなしのタスクリストが正しく保持される
  - `- [x]`（スペースなし）が正しくタスクリストとして表示される
- 合計 122 テスト全通過（タスクリスト関連 11 テスト全通過）

## [v0.5.3] - 2026-02-24
### 新機能
- Notion エクスポート形式の複数行テーブルセルの読み込みに対応
  - `preprocessNotionMarkdown()` による前処理で複数行セルを `<br>` 結合
  - ファイルを開く・ペースト・`setMarkdown()` の全パスで有効
- `alert()` をすべて非ブロッキングのトースト通知に置換
  - `showWarn()`: 黄色バナー (3秒)、テーブルセル内のブロック要素制限
  - `showError()`: 赤色バナー (5秒)、ファイル/PDF エラー

### 修正
- テーブルセル内でブロック要素（コードブロック・水平線・トグル・引用）を挿入できないよう制限
- DOMPurify の `ALLOWED_TAGS` に `del`・`s` を追加（取り消し線の round-trip 修正）

### テスト
- ラウンドトリップ E2E テスト (08-roundtrip.spec.js) を新規追加
  - Markdown → HTML → Markdown の往復検証 17 テスト
  - ネストコンテンツ（引用+リスト、多重リスト等）4 テスト
  - テーブルセル内ブロック要素禁止 9 テスト
  - Notion テーブルインポート 6 テスト
  - バナー通知の DOM 検証 4 テスト
- 合計 119 テスト全通過

## [v0.5.2] - 2026-02-22
### 修正
- 引用入力後の Enter で内容が消える不具合を修正
  - Enter は引用を終了し、引用の直後に新しい段落を挿入
  - Shift+Enter は引用内の改行として維持
- タスクリストの短縮入力を追加
  - `[] ` と `[x] ` でタスクリストを生成
  - `- [ ]` / `- [x]` は箇条書きの自動変換により到達不能なため非対応

### テスト
- E2E テストを実装仕様に合わせて更新
  - タスクリスト: `[]` / `[x]` 形式を検証
  - 引用: Enter で引用が終了し、blockquote が残る挙動を検証

## [v0.5.1] - 2026-02-21
### 改良
- 外部CDN依存を排除し、全ライブラリをローカルバンドルに変更
  - インターネット接続のないクローズド環境でも利用可能に
  - 対象ライブラリ：Marked, Turndown, Highlight.js, Mermaid, KaTeX, DOMPurify
  - `src/vendor/` にライブラリファイルとKaTeXフォントを配置
- GitHub Actions ワークフローのリリース重複問題を修正
  - リリース作成を独立ジョブに分離し、レースコンディションを解消

## [v0.5.0] - 2026-02-21
### 改良
- 画像のコピー機能を大幅改善
  - Tauri ネイティブ API（arboard）を使用したシステムクリップボードへの直接出力に対応
  - アプリ内から Web Clipboard API、Tauri API の順による段階的なフォールバック処理を実装
  - PNG 画像を Base64 エンコード→PNG バイナリデコード→RGBA ピクセル変換の流れで確実にコピー
  - 依存クレート追加：arboard 3.4、base64 0.22、image 0.25
- ウィンドウタイトルにアプリバージョンを表示
  - 起動時に Tauri の `app.getName()` と `app.getVersion()` から動的に取得
  - 例：「SuMark v0.5.0」
  - Tauri allowlist に `app` と `window.setTitle` を追加
- 引用（blockquote）入力後の改行動作を改善
  - 引用内で Enter を押した際、常に引用から抜けるように変更
  - 従来は「空行でのみ抜ける」動作でしたが、テキスト入力後の Enter でも確実に引用が終了
  - blockquote 要素内のコンテンツ全体を新しい段落に移動し、blockquote 自体を削除

### 注記
- E2E テストで「引用入力後の改行で引用が終了する」テストケースを追加
- すべて Pass（48 tests passed）

## [v0.4.2] - 2026-02-13
### 修正
- トグル内でタスクリストを作成できない問題を修正（issue #11）
- 箇条書きで Shift+Tab によるアウトデントが効かない問題を修正（issue #10）

### 改良
- 画像に代替テキストを設定・編集できるように改善（issue #9）

## [v0.4.1] - 2026-02-11
### 修正
- コードブロックへの大量コード貼り付け時のパフォーマンス問題を解決（issue #7）
  - 500行を超えるコードブロックではシンタックスハイライトを自動的にスキップ
  - 視覚的な警告表示を追加（⚠️ X行 - シンタックスハイライト無効）
  - 100行を超えるコードの貼り付け時にチャンク分割処理を実装
  - `requestAnimationFrame` を使用した非同期処理によりUIのブロックを防止
  - 500行以上の貼り付け時にプログレスインジケーターを表示
  
### 改良
- コードブロックの行数に応じた段階的な最適化
  - 100行以下：従来通りの高速処理
  - 100〜500行：チャンク分割による非同期処理
  - 500行超：チャンク処理 + シンタックスハイライトスキップ
- 大量コード貼り付け時のデバウンス時間を動的に調整（100行超の場合は500ms）

### 備考
- この版では1000行レベルのコードもスムーズに貼り付けられるようになり、アプリが固まる問題が解消されました。

## [v0.4.0] - 2026-02-11
### 追加
- ファイルドラッグ&ドロップ機能を実装
  - マークダウンファイル（.md、.markdown、.txt）をアプリウィンドウにドラッグ&ドロップして開けるようになりました
  - 複数ファイルの同時ドロップに対応
  - ドラッグ時に視覚的なフィードバック（青い破線の枠）を表示
  - 既に開いているファイルをドロップした場合は、そのタブに切り替わります
  - Tauri v1 の event.listen API を使用してファイルドロップイベントをハンドリング

### 改良
- `openFileFromPath()` 関数を追加し、ファイルパスから直接ファイルを開く処理を共通化
- ファイルオープン処理のリファクタリングにより、ダイアログとドラッグ&ドロップで同じロジックを使用

### 備考
- この版では、ユーザーがFinderから直接ファイルをドラッグ&ドロップしてアプリで開けるようになり、より直感的なファイル操作が可能になりました。

## [v0.3.2] - 2026-02-10
### 追加
- 高度な Undo/Redo システムを実装
  - 独自の undo/redo スタックによる堅牢な編集履歴管理（最大100件）
  - 選択範囲（カーソル位置）の保存・復元機能
  - キーボードショートカット対応：Cmd/Ctrl+Z（元に戻す）、Cmd/Ctrl+Shift+Z / Cmd/Ctrl+Y（やり直し）
  - すべての編集操作（テキスト入力、書式変更、要素挿入）で自動的に状態を保存

### 改良
- Turndown（HTML→Markdown 変換）の大幅な改善
  - タスクリストのチェックボックスを正確に `- [ ]` / `- [x]` 形式に変換
  - コードブロックを常にフェンスド形式（` ``` `）で出力
  - KaTeX 数式（インライン `$...$`、ディスプレイ `$$...$$`）の双方向変換に対応（`data-math` 属性を使用）
  - Mermaid ダイアグラムの Markdown への逆変換をサポート
- エディタの堅牢性と互換性の向上
  - Tauri API が利用できない環境（ブラウザモード）でのフォールバック処理を追加
  - IME（日本語入力など）のコンポジション処理を改善し、変換確定時の Enter キーを適切にハンドリング
  - `ensureEditableStart()` 関数により、エディタの先頭が常に編集可能な要素になるよう保証
  - すべての挿入操作（リンク、画像、テーブル、コードブロック、タスクリスト、区切り線、絵文字、日付／時刻、目次）で undo スタックに状態を保存
  - タブ切り替え時に undo/redo スタックをリセットし、各タブで独立した編集履歴を管理
- UI/UX の改善
  - コードブロックの行の高さを統一（line-height: 1.6）
  - 行番号ガターのスタイルを調整し、可読性を向上
  - デバッグログを追加し、開発時のトラブルシューティングを容易化

### 備考
- この版では undo/redo 機能が大幅に強化され、ブラウザ標準の `document.execCommand` から独自実装に移行しました。より細かな制御と、自動変換処理との連携が可能になっています。

## [v0.3.1] - 2026-02-09 (hotfix)
### 修正
- フロントエンドの軽微な不具合修正
  - タスクリスト挿入時のカーソル位置と表示に関する不具合を修正。チェックボックスの右側にカーソルが来るように DOM 操作を用いて挿入ロジックを改善し、ゼロ幅スペースの代わりに非改行スペース（\u00A0）を利用してカーソルが確実に表示されるようにしました。
  - タスクリスト項目の CSS を調整し、チェックボックスとテキストの垂直位置を揃えました（`display: flex; align-items: center; gap: 4px`）。
  - コードブロック挿入ダイアログの再オープン時に、Enter で複数挿入される不具合を修正。
- 取り消し線のショートカットを追加（Cmd/Ctrl+Shift+X）し、ツールバーの説明に追記。
- リリースバージョン情報を `package.json` / `Cargo.toml` / `tauri.conf.json` に反映（`0.3.1`）

## [v0.3.0] - 2026-02-08
### 追加
- KaTeX を導入して数式レンダリングをサポート（インライン `$...$` とブロック `$$...$$`）。フロントエンドに KaTeX の CSS/JS を追加し、`handleInlineAutoConversion()` で自動変換を行うようにしました。

### 改良
- 自動変換ロジックの微調整と README の更新（数式入力方法の説明を追加）。

### 備考
- v0.3.1 は v0.3.0 のソースに含まれていた、一部 UI 挙動の不具合に対するホットフィックスです。ユーザーに配布する際は署名・notarize を行って Gatekeeper 警告を防ぐことを推奨します。

---

開発チームへ: 次回リリースでは、`CHANGELOG.md` を手動で更新するフローを継続するか、GitHub Releases と連携して CI から自動生成するか決めましょう。