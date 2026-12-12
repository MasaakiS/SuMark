// @ts-check
/**
 * 15-recent-files.spec.js
 * 最近開いたファイル履歴 & クイックオープンダイアログのE2Eテスト
 */
const { test, expect } = require('./fixtures');

test.describe('最近開いたファイル履歴 & クイックオープン', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
        await app.page.evaluate(async () => {
            if (typeof clearRecentFiles === 'function') {
                await clearRecentFiles();
            }
            if (typeof hideQuickOpenDialog === 'function') {
                hideQuickOpenDialog();
            }
        });
    });

    test('ツールバーボタンでクイックオープンが開き、検索入力欄にフォーカスが当たる', async ({ app }) => {
        await app.helpers.clickToolbarButton('recentFilesBtn');
        await app.page.waitForTimeout(200);

        const overlay = app.page.locator('#quickOpenOverlay');
        await expect(overlay).toBeVisible();

        const focusedId = await app.page.evaluate(() => document.activeElement?.id);
        expect(focusedId).toBe('quickOpenInput');
    });

    test('Cmd/Ctrl+Shift+O でクイックオープンが開閉でき、Escape でも閉じる', async ({ app }) => {
        const shortcut = process.platform === 'darwin' ? 'Meta+Shift+O' : 'Control+Shift+O';
        await app.helpers.focusEditor();
        await app.page.keyboard.press(shortcut);
        await app.page.waitForTimeout(200);

        const overlay = app.page.locator('#quickOpenOverlay');
        await expect(overlay).toBeVisible();

        await app.page.keyboard.press('Escape');
        await app.page.waitForTimeout(150);
        await expect(overlay).toBeHidden();
    });

    test('履歴が空のときに案内メッセージが表示される', async ({ app }) => {
        await app.helpers.clickToolbarButton('recentFilesBtn');
        await app.page.waitForTimeout(200);

        const emptyText = await app.page.locator('#quickOpenList .quick-open-empty').textContent();
        expect(emptyText).toContain('最近開いたファイルはありません');
    });

    test('履歴追加・LRU順序・インクリメンタル絞り込み・キーボード選択が動作する', async ({ app }) => {
        await app.page.evaluate(async () => {
            await addRecentFile('/workspace/docs/alpha.md');
            await addRecentFile('/workspace/notes/beta.md');
            await addRecentFile('/workspace/docs/gamma.md');
            // alpha を再度開くと先頭へ移動する
            await addRecentFile('/workspace/docs/alpha.md');
        });

        await app.helpers.clickToolbarButton('recentFilesBtn');
        await app.page.waitForTimeout(200);

        const titles = await app.page.locator('#quickOpenList .quick-open-item-title').allTextContents();
        expect(titles).toEqual(['alpha.md', 'gamma.md', 'beta.md']);

        // 絞り込み検索（スペース区切りAND検索）
        await app.page.fill('#quickOpenInput', 'docs gamma');
        await app.page.waitForTimeout(150);

        const filteredTitles = await app.page.locator('#quickOpenList .quick-open-item-title').allTextContents();
        expect(filteredTitles).toEqual(['gamma.md']);

        // 絞り込み解除して ArrowDown で 2 件目を選択
        await app.page.fill('#quickOpenInput', '');
        await app.page.waitForTimeout(100);
        await app.page.keyboard.press('ArrowDown');
        await app.page.waitForTimeout(100);

        const selectedPath = await app.page.locator('#quickOpenList .quick-open-item.selected').getAttribute('data-path');
        expect(selectedPath).toBe('/workspace/docs/gamma.md');
    });

    test('個別削除ボタンと履歴クリアボタンが動作する', async ({ app }) => {
        await app.page.evaluate(async () => {
            await addRecentFile('/workspace/one.md');
            await addRecentFile('/workspace/two.md');
        });

        await app.helpers.clickToolbarButton('recentFilesBtn');
        await app.page.waitForTimeout(200);

        // 先頭（two.md）の削除ボタンをクリック
        await app.page.locator('#quickOpenList .quick-open-item').first().locator('.quick-open-item-remove').click();
        await app.page.waitForTimeout(150);

        const remaining = await app.page.locator('#quickOpenList .quick-open-item-title').allTextContents();
        expect(remaining).toEqual(['one.md']);

        // 全クリア
        await app.page.locator('#quickOpenClearBtn').click();
        await app.page.waitForTimeout(150);

        const count = await app.page.locator('#quickOpenList .quick-open-item').count();
        expect(count).toBe(0);
    });

    test('履歴から Enter で既存のモックファイルを開ける（開いているタブにはバッジ表示）', async ({ app }) => {
        await app.page.evaluate(async () => {
            // ブラウザモードの readTextFile をモックしてファイルオープンを検証
            readTextFile = async (p) => `# Loaded from ${p}\n\nHello Quick Open`;
            await addRecentFile('/workspace/readme.md');
        });

        await app.helpers.clickToolbarButton('recentFilesBtn');
        await app.page.waitForTimeout(200);
        await app.page.keyboard.press('Enter');
        await app.page.waitForTimeout(300);

        await expect(app.page.locator('#quickOpenOverlay')).toBeHidden();
        const editorText = await app.page.locator('#editor').innerText();
        expect(editorText).toContain('Loaded from /workspace/readme.md');

        // 再度開くと「開いています」バッジが表示される
        await app.helpers.clickToolbarButton('recentFilesBtn');
        await app.page.waitForTimeout(200);
        const badgeText = await app.page.locator('#quickOpenList .quick-open-item-badge').first().textContent();
        expect(badgeText).toBe('開いています');
    });
});
