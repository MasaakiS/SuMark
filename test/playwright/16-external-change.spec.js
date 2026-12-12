// @ts-check
/**
 * 16-external-change.spec.js
 * 外部変更の検知と再読み込み通知のE2Eテスト
 */
const { test, expect } = require('./fixtures');

test.describe('外部変更の検知と再読み込み通知', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
        await app.page.evaluate(() => {
            window.__mockFiles = {};
            window.__mockMtimes = {};
            window.__mockGetFileMtime = async (p) => {
                if (Object.prototype.hasOwnProperty.call(window.__mockMtimes, p)) {
                    return window.__mockMtimes[p];
                }
                return undefined;
            };
            readTextFile = async (p) => {
                if (Object.prototype.hasOwnProperty.call(window.__mockFiles, p)) {
                    return window.__mockFiles[p];
                }
                throw new Error('File not found: ' + p);
            };
        });
    });

    test('外部更新を検知すると非ブロッキングバナーが表示され、再読み込みで最新内容が反映される', async ({ app }) => {
        await app.page.evaluate(async () => {
            const p = '/workspace/doc.md';
            window.__mockFiles[p] = '# 初期タイトル\n\n初期本文';
            window.__mockMtimes[p] = 1000;
            await openFileFromPath(p);
        });

        await expect(app.page.locator('#externalChangeBanner')).toBeHidden();
        expect(await app.page.locator('#editor').innerText()).toContain('初期タイトル');

        // 外部でファイルを更新してチェックを実行
        await app.page.evaluate(async () => {
            const p = '/workspace/doc.md';
            window.__mockFiles[p] = '# 外部更新後タイトル\n\n新しい内容';
            window.__mockMtimes[p] = 2000;
            await checkActiveTabExternalChange();
        });

        const banner = app.page.locator('#externalChangeBanner');
        await expect(banner).toBeVisible();
        expect(await app.page.locator('#externalChangeMessage').textContent()).toContain('外部で変更されました');

        // 再読み込みボタンをクリック
        await app.page.locator('#externalChangeReloadBtn').click();
        await app.page.waitForTimeout(200);

        await expect(banner).toBeHidden();
        expect(await app.page.locator('#editor').innerText()).toContain('外部更新後タイトル');
    });

    test('未保存編集がある状態で外部更新を検知すると警告文言に切り替わる', async ({ app }) => {
        await app.page.evaluate(async () => {
            const p = '/workspace/dirty.md';
            window.__mockFiles[p] = '元の文章';
            window.__mockMtimes[p] = 1000;
            await openFileFromPath(p);
        });

        // エディタを編集して未保存状態にする
        await app.helpers.focusEditor();
        await app.page.keyboard.type('ローカル編集');
        await app.page.waitForTimeout(150);

        await app.page.evaluate(async () => {
            const p = '/workspace/dirty.md';
            window.__mockFiles[p] = '外部編集';
            window.__mockMtimes[p] = 2000;
            await checkActiveTabExternalChange();
        });

        await expect(app.page.locator('#externalChangeBanner')).toBeVisible();
        expect(await app.page.locator('#externalChangeMessage').textContent()).toContain('未保存の編集は破棄されます');
        expect(await app.page.locator('#externalChangeReloadBtn').textContent()).toBe('変更を破棄して再読み込み');
    });

    test('「無視」で同じ更新の再通知を抑止し、さらに新しい更新があれば再表示される', async ({ app }) => {
        await app.page.evaluate(async () => {
            const p = '/workspace/ignore.md';
            window.__mockFiles[p] = 'v1';
            window.__mockMtimes[p] = 1000;
            await openFileFromPath(p);

            window.__mockFiles[p] = 'v2';
            window.__mockMtimes[p] = 2000;
            await checkActiveTabExternalChange();
        });

        const banner = app.page.locator('#externalChangeBanner');
        await expect(banner).toBeVisible();

        // 無視をクリック
        await app.page.locator('#externalChangeDismissBtn').click();
        await expect(banner).toBeHidden();

        // 同じ mtime=2000 のまま再チェックしても再表示されない
        await app.page.evaluate(async () => {
            await checkActiveTabExternalChange();
        });
        await expect(banner).toBeHidden();

        // さらに新しい mtime=3000 になると再表示される
        await app.page.evaluate(async () => {
            window.__mockMtimes['/workspace/ignore.md'] = 3000;
            await checkActiveTabExternalChange();
        });
        await expect(banner).toBeVisible();
    });

    test('ファイルが外部で削除された場合は削除通知バナーが表示され、再読み込みボタンは非表示になる', async ({ app }) => {
        await app.page.evaluate(async () => {
            const p = '/workspace/deleted.md';
            window.__mockFiles[p] = '削除される前';
            window.__mockMtimes[p] = 1000;
            await openFileFromPath(p);

            window.__mockMtimes[p] = null;
            await checkActiveTabExternalChange();
        });

        const banner = app.page.locator('#externalChangeBanner');
        await expect(banner).toBeVisible();
        expect(await banner.getAttribute('data-change-type')).toBe('deleted');
        await expect(app.page.locator('#externalChangeReloadBtn')).toBeHidden();
        expect(await app.page.locator('#externalChangeMessage').textContent()).toContain('削除または移動');
    });

    test('別のタブに切り替えると通知バナーがそのタブの状態に合わせて切り替わる', async ({ app }) => {
        await app.page.evaluate(async () => {
            window.__mockFiles['/workspace/a.md'] = 'A';
            window.__mockMtimes['/workspace/a.md'] = 1000;
            window.__mockFiles['/workspace/b.md'] = 'B';
            window.__mockMtimes['/workspace/b.md'] = 1000;
            await openFileFromPath('/workspace/a.md');
            await openFileFromPath('/workspace/b.md');

            // b.md だけ外部更新
            window.__mockMtimes['/workspace/b.md'] = 2000;
            await checkActiveTabExternalChange();
        });

        const banner = app.page.locator('#externalChangeBanner');
        await expect(banner).toBeVisible();

        // a.md タブへ切り替え → バナー非表示
        await app.page.evaluate(() => {
            const tabA = tabs.find(t => t.filePath === '/workspace/a.md');
            if (tabA) switchTab(tabA.id);
        });
        await app.page.waitForTimeout(150);
        await expect(banner).toBeHidden();

        // b.md タブへ戻す → バナー再表示
        await app.page.evaluate(() => {
            const tabB = tabs.find(t => t.filePath === '/workspace/b.md');
            if (tabB) switchTab(tabB.id);
        });
        await app.page.waitForTimeout(150);
        await expect(banner).toBeVisible();
    });
});
