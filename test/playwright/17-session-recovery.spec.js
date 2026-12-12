// @ts-check
/**
 * 17-session-recovery.spec.js
 * セッション復元 & 自動バックアップ（クラッシュリカバリ）のE2Eテスト
 */
const { test, expect } = require('./fixtures');

test.describe('セッション復元 & 自動バックアップ', () => {
    test.beforeEach(async ({ app }) => {
        await app.page.evaluate(async () => {
            if (typeof clearSavedSession === 'function') {
                await clearSavedSession();
            }
        });
        await app.helpers.clearEditor();
    });

    test('未保存の無題タブがバックアップされ、再読み込み（再起動相当）後に自動復元される', async ({ app }) => {
        await app.helpers.typeInEditor('クラッシュ復旧テストの下書き内容');
        await app.page.waitForTimeout(200);

        // 明示的にスナップショットを即時保存
        await app.page.evaluate(async () => {
            await saveSessionSnapshot();
        });

        // ページをリロードして再起動をシミュレート
        await app.page.reload({ waitUntil: 'load' });
        await app.page.locator('#editor').waitFor({ state: 'visible', timeout: 15000 });
        await app.page.waitForTimeout(400);

        const editorText = await app.page.locator('#editor').innerText();
        expect(editorText).toContain('クラッシュ復旧テストの下書き内容');

        const isModified = await app.page.evaluate(() => {
            const tab = getActiveTab();
            return !!(tab && tab.isModified);
        });
        expect(isModified).toBe(true);
    });

    test('複数タブとアクティブタブ位置が復元される', async ({ app }) => {
        await app.page.evaluate(async () => {
            // タブ1: 無題の下書き
            setMarkdown('# タブ1の下書き');
            markModified();

            // タブ2: 別の無題の下書き
            createTab(null, '無題', '<p><br></p>');
            setMarkdown('# タブ2の下書き');
            markModified();

            // タブ1をアクティブにして保存
            switchTab(tabs[0].id);
            await saveSessionSnapshot();
        });

        await app.page.reload({ waitUntil: 'load' });
        await app.page.locator('#editor').waitFor({ state: 'visible', timeout: 15000 });
        await app.page.waitForTimeout(400);

        const state = await app.page.evaluate(() => ({
            tabCount: tabs.length,
            activeText: editor.innerText,
            tabTexts: tabs.map(t => t.lastMarkdownSnapshot || t.content),
        }));

        expect(state.tabCount).toBe(2);
        expect(state.activeText).toContain('タブ1の下書き');
    });

    test('保存済みファイルは下書きが削除され、破棄終了時は未保存下書きが復活しない', async ({ app }) => {
        await app.page.evaluate(async () => {
            setMarkdown('破棄されるべき下書き');
            markModified();
            await saveSessionSnapshot();
        });

        // 下書きが保存されていることを確認
        const hasDraftBefore = await app.page.evaluate(() => {
            const raw = localStorage.getItem('sumark_session_v1');
            if (!raw) return false;
            const parsed = JSON.parse(raw);
            return parsed.tabs.some(t => t.hasDraft);
        });
        expect(hasDraftBefore).toBe(true);

        // 破棄終了相当でセッション保存
        await app.page.evaluate(async () => {
            await saveSessionSnapshot({ excludeUnsavedDrafts: true });
        });

        // 再読み込み後に破棄した下書きが復活しないこと
        await app.page.reload({ waitUntil: 'load' });
        await app.page.locator('#editor').waitFor({ state: 'visible', timeout: 15000 });
        await app.page.waitForTimeout(400);

        const editorText = (await app.page.locator('#editor').innerText()).trim();
        expect(editorText).not.toContain('破棄されるべき下書き');
    });

    test('タブを保存すると該当タブの下書きファイルがクリーンアップされる', async ({ app }) => {
        await app.page.evaluate(async () => {
            writeTextFile = async () => {};
            tauriSave = async () => '/workspace/saved-note.md';
            setMarkdown('# 保存テスト');
            markModified();
            await saveSessionSnapshot();
        });

        const draftKey = await app.page.evaluate(() => getActiveTab().draftKey);
        const draftBefore = await app.page.evaluate((k) => localStorage.getItem('sumark_draft_v1_' + k), draftKey);
        expect(draftBefore).toContain('保存テスト');

        // 保存を実行
        await app.page.evaluate(async () => {
            await saveFile();
        });

        const draftAfter = await app.page.evaluate((k) => localStorage.getItem('sumark_draft_v1_' + k), draftKey);
        expect(draftAfter).toBeNull();
    });
});
