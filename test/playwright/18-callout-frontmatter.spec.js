// @ts-check
/**
 * 18-callout-frontmatter.spec.js
 * GitHub風コールアウト / アラート と YAML Frontmatter のE2Eテスト
 */
const { test, expect } = require('./fixtures');

test.describe('GitHub風コールアウト / アラート', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
    });

    test('5種類のコールアウト（NOTE/TIP/IMPORTANT/WARNING/CAUTION）がレンダリングされラウンドトリップ保持される', async ({ app }) => {
        const md = [
            '> [!NOTE]',
            '> 補足情報です。',
            '',
            '> [!TIP]',
            '> 便利なヒントです。',
            '',
            '> [!IMPORTANT]',
            '> 重要な注意点です。',
            '',
            '> [!WARNING]',
            '> 警告メッセージです。',
            '',
            '> [!CAUTION]',
            '> 危険な操作に注意してください。',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        const types = await app.page.evaluate(() =>
            Array.from(document.querySelectorAll('#editor blockquote.callout')).map(el => el.getAttribute('data-callout'))
        );
        expect(types).toEqual(['note', 'tip', 'important', 'warning', 'caution']);

        const out = await app.page.evaluate(() => getMarkdown());
        expect(out).toContain('> [!NOTE]\n> 補足情報です。');
        expect(out).toContain('> [!TIP]\n> 便利なヒントです。');
        expect(out).toContain('> [!IMPORTANT]\n> 重要な注意点です。');
        expect(out).toContain('> [!WARNING]\n> 警告メッセージです。');
        expect(out).toContain('> [!CAUTION]\n> 危険な操作に注意してください。');
    });

    test('ツールバーからコールアウトを挿入し、種別ドロップダウンで変更・削除できる', async ({ app }) => {
        await app.helpers.clickToolbarButton('calloutBtn');
        await app.page.waitForTimeout(150);

        const callout = app.page.locator('#editor blockquote.callout');
        await expect(callout).toHaveCount(1);
        expect(await callout.getAttribute('data-callout')).toBe('note');

        // 本文を入力
        await app.page.keyboard.type('アラート本文');
        await app.page.waitForTimeout(100);

        // 種別を warning へ変更
        await callout.locator('.callout-type-select').selectOption('warning');
        await app.page.waitForTimeout(100);

        expect(await callout.getAttribute('data-callout')).toBe('warning');
        const md = await app.page.evaluate(() => getMarkdown());
        expect(md).toContain('> [!WARNING]\n> アラート本文');

        // 削除ボタンで削除
        await callout.locator('.callout-delete-btn').click();
        await app.page.waitForTimeout(100);
        await expect(callout).toHaveCount(0);
    });

    test('引用内で [!TIP] + スペース入力するとコールアウトへ自動変換される', async ({ app }) => {
        await app.helpers.typeInEditor('> [!TIP] ');
        await app.page.waitForTimeout(200);

        const callout = app.page.locator('#editor blockquote.callout');
        await expect(callout).toHaveCount(1);
        expect(await callout.getAttribute('data-callout')).toBe('tip');
    });

    test('タブ切替後もコールアウト構造と種別変更機能が維持される', async ({ app }) => {
        await app.page.evaluate(() => {
            setMarkdown('> [!IMPORTANT]\n> タブ切替テスト');
            markModified();
            const tab1Id = getActiveTab().id;
            createTab(null, '別タブ', '<p>別タブ内容</p>');
            switchTab(tab1Id);
        });
        await app.page.waitForTimeout(200);

        const callout = app.page.locator('#editor blockquote.callout');
        await expect(callout).toHaveCount(1);
        expect(await callout.getAttribute('data-callout')).toBe('important');

        await callout.locator('.callout-type-select').selectOption('caution');
        const md = await app.page.evaluate(() => getMarkdown());
        expect(md).toContain('> [!CAUTION]\n> タブ切替テスト');
    });
});

test.describe('YAML Frontmatter の保持・編集対応', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
    });

    test('先頭の YAML Frontmatter が折りたたみヘッダーとして表示され、インデント含めてラウンドトリップ保持される', async ({ app }) => {
        const md = [
            '---',
            'title: SuMark ガイド',
            'date: 2026-12-11',
            'tags:',
            '  - markdown',
            '  - tauri',
            '---',
            '',
            '# 本文見出し',
            '',
            '通常の段落です。',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        const fmBlock = app.page.locator('#editor details.frontmatter-block');
        await expect(fmBlock).toHaveCount(1);
        // デフォルトは折りたたみ状態
        expect(await fmBlock.getAttribute('open')).toBeNull();
        expect(await fmBlock.locator('.frontmatter-preview').textContent()).toContain('title: SuMark ガイド');

        // 通常の水平線 <hr> にはなっていないこと
        await expect(app.page.locator('#editor hr')).toHaveCount(0);

        const out = await app.page.evaluate(() => getMarkdown());
        expect(out.startsWith('---\ntitle: SuMark ガイド\ndate: 2026-12-11\ntags:\n  - markdown\n  - tauri\n---\n\n')).toBe(true);
        expect(out).toContain('# 本文見出し');
    });

    test('本文中の水平線（---）は Frontmatter と誤認されない', async ({ app }) => {
        const md = '# タイトル\n\n---\n\n段落テキスト';
        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        await expect(app.page.locator('#editor details.frontmatter-block')).toHaveCount(0);
        await expect(app.page.locator('#editor hr')).toHaveCount(1);
    });

    test('ツールバーから Frontmatter を挿入・編集でき、タブ切替後も編集内容が保持される', async ({ app }) => {
        await app.helpers.typeInEditor('# 記事本文');
        await app.helpers.clickToolbarButton('frontmatterBtn');
        await app.page.waitForTimeout(150);

        const fmBlock = app.page.locator('#editor details.frontmatter-block');
        await expect(fmBlock).toHaveCount(1);
        expect(await fmBlock.getAttribute('open')).not.toBeNull();

        const textarea = fmBlock.locator('.frontmatter-textarea');
        await textarea.fill('title: 編集したタイトル\npublished: true');
        await app.page.waitForTimeout(100);

        // 別タブへ切り替えて戻る
        await app.page.evaluate(() => {
            const tab1Id = getActiveTab().id;
            createTab(null, '別タブ', '<p>hello</p>');
            switchTab(tab1Id);
        });
        await app.page.waitForTimeout(200);

        const out = await app.page.evaluate(() => getMarkdown());
        expect(out).toContain('---\ntitle: 編集したタイトル\npublished: true\n---');
        expect(out).toContain('# 記事本文');
    });

    test('Frontmatter と通常のトグル（details）が共存しても互いに干渉しない', async ({ app }) => {
        const md = [
            '---',
            'title: 共存テスト',
            '---',
            '',
            '<details>',
            '<summary>詳細を開く</summary>',
            '',
            'トグル内の本文',
            '',
            '</details>',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        await expect(app.page.locator('#editor details.frontmatter-block')).toHaveCount(1);
        await expect(app.page.locator('#editor details:not(.frontmatter-block)')).toHaveCount(1);
        // Frontmatter にはトグル用削除ボタンが付与されないこと
        await expect(app.page.locator('#editor details.frontmatter-block .toggle-delete-btn')).toHaveCount(0);

        const out = await app.page.evaluate(() => getMarkdown());
        expect(out).toContain('---\ntitle: 共存テスト\n---');
        expect(out).toContain('<details>\n<summary>詳細を開く</summary>');
    });
});
