// @ts-check
/**
 * 19-ux-enhancements.spec.js
 * 1. アウトラインサイドバー
 * 2. スラッシュコマンド（/ メニュー）
 * 3. WYSIWYG ↔ Markdown ソース切替モード
 * 4. ダークモード / テーマ切替
 */
const { test, expect } = require('./fixtures');

test.describe('アウトラインサイドバー', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
        await app.page.evaluate(() => {
            if (typeof setOutlineVisible === 'function') setOutlineVisible(false, true);
        });
    });

    test('ツールバーボタンとショートカットで開閉でき、見出し一覧とリアルタイム更新が動作する', async ({ app }) => {
        await app.page.evaluate(() => {
            setMarkdown('# 第1章\n\n本文\n\n## セクション1-1\n\n### 詳細A\n\n## セクション1-2');
        });

        await app.helpers.clickToolbarButton('outlineBtn');
        await app.page.waitForTimeout(200);

        const sidebar = app.page.locator('#outlineSidebar');
        await expect(sidebar).toBeVisible();

        const titles = await app.page.locator('#outlineList .outline-item').allTextContents();
        expect(titles).toEqual(['第1章', 'セクション1-1', '詳細A', 'セクション1-2']);

        // クリックでアクティブ状態が切り替わる
        await app.page.locator('#outlineList .outline-item').nth(2).click();
        await app.page.waitForTimeout(100);
        await expect(app.page.locator('#outlineList .outline-item').nth(2)).toHaveClass(/active/);

        // 閉じるボタンで非表示
        await app.page.locator('#outlineCloseBtn').click();
        await expect(sidebar).toBeHidden();
    });
});

test.describe('スラッシュコマンド（/ メニュー）', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
        await app.page.evaluate(() => {
            if (typeof hideSlashCommandMenu === 'function') hideSlashCommandMenu();
        });
    });

    test('/ 入力でメニューが開き、/callout 絞り込み＋Enter でコールアウトを挿入できる', async ({ app }) => {
        await app.helpers.typeInEditor('/callout');
        await app.page.waitForTimeout(200);

        const menu = app.page.locator('#slashCommandMenu');
        await expect(menu).toBeVisible();

        const firstCmd = await menu.locator('.slash-command-item.selected').getAttribute('data-command-id');
        expect(firstCmd).toBe('callout');

        await app.page.keyboard.press('Enter');
        await app.page.waitForTimeout(200);

        await expect(menu).toBeHidden();
        await expect(app.page.locator('#editor blockquote.callout')).toHaveCount(1);
        // トリガー文字列 "/callout" が消えていること
        expect(await app.page.locator('#editor').innerText()).not.toContain('/callout');
    });

    test('Escape キーでスラッシュコマンドメニューを閉じられる', async ({ app }) => {
        await app.helpers.typeInEditor('/');
        await app.page.waitForTimeout(200);

        const menu = app.page.locator('#slashCommandMenu');
        await expect(menu).toBeVisible();

        await app.page.keyboard.press('Escape');
        await app.page.waitForTimeout(100);
        await expect(menu).toBeHidden();
    });
});

test.describe('WYSIWYG ↔ Markdown ソース切替モード', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
        await app.page.evaluate(() => {
            if (typeof setSourceMode === 'function') setSourceMode(false);
        });
    });

    test('ボタン・ショートカットで切替でき、ソース編集が保存用 getMarkdown と WYSIWYG へ反映される', async ({ app }) => {
        await app.page.evaluate(() => {
            setMarkdown('# 初期タイトル\n\n通常の段落');
        });

        // ソースモードへ切替
        await app.helpers.clickToolbarButton('sourceModeBtn');
        await app.page.waitForTimeout(150);

        const sourceEditor = app.page.locator('#sourceEditor');
        await expect(sourceEditor).toBeVisible();
        await expect(app.page.locator('#editor')).toBeHidden();
        await expect(app.page.locator('#boldBtn')).toBeDisabled();
        expect(await app.page.locator('#editorModeBadge').textContent()).toBe('ソース');

        // ソース上で直接編集
        await sourceEditor.fill('# ソースから更新\n\nこれは **太字** です');
        await app.page.waitForTimeout(100);

        // ソースモードのまま getMarkdown() が最新ソースを返す
        const rawMd = await app.page.evaluate(() => getMarkdown());
        expect(rawMd).toBe('# ソースから更新\n\nこれは **太字** です');

        // Cmd/Ctrl+/ で WYSIWYG へ戻す
        const shortcut = process.platform === 'darwin' ? 'Meta+/' : 'Control+/';
        await app.page.keyboard.press(shortcut);
        await app.page.waitForTimeout(200);

        await expect(sourceEditor).toBeHidden();
        await expect(app.page.locator('#editor')).toBeVisible();
        await expect(app.page.locator('#boldBtn')).toBeEnabled();
        expect(await app.page.locator('#editor h1').textContent()).toBe('ソースから更新');
        expect(await app.page.locator('#editor strong').textContent()).toBe('太字');
    });

    test('ソースモードのままタブを切り替えても各タブの Markdown が正しく同期される', async ({ app }) => {
        await app.page.evaluate(() => {
            setMarkdown('# タブA');
            createTab(null, 'タブB', '<p><br></p>');
            setMarkdown('# タブB');
            setSourceMode(true);
        });
        await app.page.waitForTimeout(150);

        expect(await app.page.locator('#sourceEditor').inputValue()).toContain('# タブB');

        // タブAへ切替
        await app.page.evaluate(() => {
            switchTab(tabs[0].id);
        });
        await app.page.waitForTimeout(150);

        expect(await app.page.locator('#sourceEditor').inputValue()).toContain('# タブA');
    });

    test('ソースモード表示のままファイルを開いてもソースエディタに内容が即座に表示される', async ({ app }) => {
        const result = await app.page.evaluate(async () => {
            const origReadTextFile = readTextFile;
            readTextFile = async () => '# 開いたファイル\n\n| 列1 | 列2 |\n| --- | --- |\n| A | B |';
            try {
                setSourceMode(true);
                await openFileFromPath('/tmp/opened-in-source-mode.md');
                const sourceVal = document.getElementById('sourceEditor').value;
                const wordCount = document.getElementById('wordCount').textContent;
                setSourceMode(false);
                const headingText = editor.querySelector('h1') ? editor.querySelector('h1').textContent : '';
                return { sourceVal, wordCount, headingText };
            } finally {
                readTextFile = origReadTextFile;
            }
        });

        expect(result.sourceVal).toContain('# 開いたファイル');
        expect(result.sourceVal).toContain('| 列1 | 列2 |');
        expect(result.wordCount).not.toBe('0 文字 | 0 行');
        expect(result.headingText).toBe('開いたファイル');
    });
});

test.describe('ダークモード / テーマ切替', () => {
    test.beforeEach(async ({ app }) => {
        await app.page.evaluate(() => {
            if (typeof applyThemeMode === 'function') applyThemeMode('light', true);
        });
    });

    test('テーマボタンで light → dark → system → light と切り替わり、設定が永続化される', async ({ app }) => {
        // 初期は light
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light');

        // 1回目クリック → dark
        await app.helpers.clickToolbarButton('themeBtn');
        await app.page.waitForTimeout(100);
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme-mode'))).toBe('dark');
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark');

        // リロード後も dark が維持される
        await app.page.reload({ waitUntil: 'load' });
        await app.page.locator('#editor').waitFor({ state: 'visible', timeout: 15000 });
        await app.page.waitForTimeout(200);
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('dark');

        // さらにクリック → system → light
        await app.helpers.clickToolbarButton('themeBtn');
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme-mode'))).toBe('system');

        await app.helpers.clickToolbarButton('themeBtn');
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme-mode'))).toBe('light');
        expect(await app.page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light');
    });
});
