// @ts-check
/**
 * 22-extended-markdown-and-rich-copy.spec.js
 * v2.1.0 新機能:
 *  - Markdown 拡張 6 機能（ハイライト・上付き・下付き・脚注・定義リスト・略語）
 *  - リッチテキスト（HTML）としてコピー & 通常コピー時の UI 部品除去
 */
const { test, expect } = require('./fixtures');

test.describe('Markdown 拡張構文（ハイライト・上付き・下付き・脚注・定義リスト・略語）', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
    });

    test('ハイライト・上付き・下付きが描画され、取り消し線およびコードブロックを壊さずラウンドトリップ保持される', async ({ app }) => {
        const md = [
            'ここは==重要ポイント==で、水はH~2~O、面積は10^2^、~~取り消し線~~も共存します。',
            '',
            'インラインコード内の `==keep== ^2^ ~2~` は変換しない。',
            '',
            '```txt',
            '==not highlight== ^not sup^ ~not sub~',
            '```',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        const result = await app.page.evaluate(() => ({
            marks: Array.from(document.querySelectorAll('#editor mark')).map(e => e.textContent),
            subs: Array.from(document.querySelectorAll('#editor sub')).map(e => e.textContent),
            sups: Array.from(document.querySelectorAll('#editor sup')).map(e => e.textContent),
            dels: Array.from(document.querySelectorAll('#editor del')).map(e => e.textContent),
            codeText: document.querySelector('#editor pre code')?.textContent?.trim(),
            inlineCode: document.querySelector('#editor p code')?.textContent,
        }));

        expect(result.marks).toEqual(['重要ポイント']);
        expect(result.subs).toEqual(['2']);
        expect(result.sups).toEqual(['2']);
        expect(result.dels).toEqual(['取り消し線']);
        expect(result.inlineCode).toBe('==keep== ^2^ ~2~');
        expect(result.codeText).toBe('==not highlight== ^not sup^ ~not sub~');

        // 2回連続ラウンドトリップ
        const round1 = await app.page.evaluate(() => getMarkdown());
        expect(round1).toContain('==重要ポイント==');
        expect(round1).toContain('H~2~O');
        expect(round1).toContain('10^2^');
        expect(round1).toContain('~~取り消し線~~');
        expect(round1).toContain('==not highlight== ^not sup^ ~not sub~');

        await app.page.evaluate((src) => setMarkdown(src), round1);
        await app.page.waitForTimeout(100);
        const round2 = await app.page.evaluate(() => getMarkdown());
        expect(round2).toBe(round1);
    });

    test('入力時のインライン自動変換で ==highlight==, ^sup^, ~sub~ が変換される', async ({ app }) => {
        await app.helpers.typeInEditor('テスト ==強調== と H~2~O と x^2^ です');
        await app.page.waitForTimeout(200);

        const converted = await app.page.evaluate(() => ({
            mark: document.querySelector('#editor mark')?.textContent,
            sub: document.querySelector('#editor sub')?.textContent,
            sup: document.querySelector('#editor sup')?.textContent,
        }));

        expect(converted.mark).toBe('強調');
        expect(converted.sub).toBe('2');
        expect(converted.sup).toBe('2');
    });

    test('脚注（[^1] / [^note]）がレンダリングされ、クリックジャンプ・ツールチップ・コード保護・ラウンドトリップが機能する', async ({ app }) => {
        const md = [
            'SuMark は完全オフラインです[^1]。詳細は補足[^note]を参照。',
            '',
            '```markdown',
            'コード内の[^1]は脚注にしない',
            '[^1]: コード内の定義',
            '```',
            '',
            '[^1]: 外部 CDN に依存しません。',
            '[^note]: 複数行の脚注テスト',
            '    2行目の説明です。',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        const state = await app.page.evaluate(() => ({
            refs: Array.from(document.querySelectorAll('#editor sup.footnote-ref')).map(el => ({
                id: el.getAttribute('data-footnote-id'),
                label: el.textContent,
                title: el.querySelector('a.footnote-ref-link')?.getAttribute('title'),
            })),
            items: Array.from(document.querySelectorAll('#editor .footnote-item')).map(el => ({
                id: el.getAttribute('data-footnote-id'),
                text: el.querySelector('.footnote-content')?.textContent,
            })),
            codeText: document.querySelector('#editor pre code')?.textContent,
        }));

        expect(state.refs.length).toBe(2);
        expect(state.refs[0]).toEqual({
            id: '1',
            label: '[1]',
            title: '外部 CDN に依存しません。',
        });
        expect(state.refs[1].id).toBe('note');
        expect(state.refs[1].label).toBe('[2]');
        expect(state.items.length).toBe(2);
        expect(state.codeText).toContain('[^1]: コード内の定義');

        // 参照リンクをクリックすると脚注項目が一時ハイライトされる
        await app.page.locator('#editor sup.footnote-ref[data-footnote-id="1"] a.footnote-ref-link').click();
        await app.page.waitForTimeout(100);
        const highlighted = await app.page.evaluate(() =>
            document.querySelector('#editor .footnote-item[data-footnote-id="1"]')?.classList.contains('footnote-highlight')
        );
        expect(highlighted).toBe(true);

        // ラウンドトリップ
        const out1 = await app.page.evaluate(() => getMarkdown());
        expect(out1).toContain('[^1]');
        expect(out1).toContain('[^note]');
        expect(out1).toContain('[^1]: 外部 CDN に依存しません。');
        expect(out1).toContain('[^note]: 複数行の脚注テスト');
        expect(out1).toContain('[^1]: コード内の定義');

        await app.page.evaluate((src) => setMarkdown(src), out1);
        await app.page.waitForTimeout(100);
        const out2 = await app.page.evaluate(() => getMarkdown());
        expect(out2).toBe(out1);
    });

    test('定義リスト（用語 / : 定義）が <dl><dt><dd> として描画されラウンドトリップ保持される', async ({ app }) => {
        const md = [
            'SuMark',
            ': Tauri ベースの WYSIWYG Markdown エディタ',
            ': 完全オフラインで動作します',
            '',
            'Markdown',
            ': 軽量マークアップ言語',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        const dlState = await app.page.evaluate(() => ({
            dlCount: document.querySelectorAll('#editor dl').length,
            dts: Array.from(document.querySelectorAll('#editor dl dt')).map(e => e.textContent),
            dds: Array.from(document.querySelectorAll('#editor dl dd')).map(e => e.textContent),
        }));

        expect(dlState.dlCount).toBe(1);
        expect(dlState.dts).toEqual(['SuMark', 'Markdown']);
        expect(dlState.dds).toEqual([
            'Tauri ベースの WYSIWYG Markdown エディタ',
            '完全オフラインで動作します',
            '軽量マークアップ言語',
        ]);

        const out1 = await app.page.evaluate(() => getMarkdown());
        expect(out1).toContain('SuMark\n: Tauri ベースの WYSIWYG Markdown エディタ\n: 完全オフラインで動作します');
        expect(out1).toContain('Markdown\n: 軽量マークアップ言語');

        await app.page.evaluate((src) => setMarkdown(src), out1);
        await app.page.waitForTimeout(100);
        const out2 = await app.page.evaluate(() => getMarkdown());
        expect(out2).toBe(out1);
    });

    test('略語（*[HTML]: ...）が本文へ <abbr> 適用され、定義ブロックの編集・タブ切替・ラウンドトリップが保持される', async ({ app }) => {
        const md = [
            'HTMLとCSSで描画します。XHTMLや `HTML` は置換しません。',
            '',
            '*[HTML]: Hyper Text Markup Language',
            '*[CSS]: Cascading Style Sheets',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        const abbrState = await app.page.evaluate(() => ({
            abbrs: Array.from(document.querySelectorAll('#editor abbr')).map(el => ({
                text: el.textContent,
                title: el.getAttribute('title'),
            })),
            codeAbbrCount: document.querySelectorAll('#editor code abbr').length,
            hasBlock: !!document.querySelector('#editor details.abbr-definitions-block'),
        }));

        expect(abbrState.abbrs).toEqual([
            { text: 'HTML', title: 'Hyper Text Markup Language' },
            { text: 'CSS', title: 'Cascading Style Sheets' },
        ]);
        expect(abbrState.codeAbbrCount).toBe(0);
        expect(abbrState.hasBlock).toBe(true);

        // タブ切替後も略語定義ブロックが保持される
        await app.page.evaluate(() => {
            markModified();
            const tab1Id = getActiveTab().id;
            createTab(null, '別タブ', '<p>別タブ</p>');
            switchTab(tab1Id);
        });
        await app.page.waitForTimeout(150);

        const out1 = await app.page.evaluate(() => getMarkdown());
        expect(out1).toContain('HTMLとCSSで描画します。XHTMLや `HTML` は置換しません。');
        expect(out1).toContain('*[HTML]: Hyper Text Markup Language');
        expect(out1).toContain('*[CSS]: Cascading Style Sheets');
    });

    test('ツールバーのハイライト・上付き・下付きボタンで選択テキストを装飾および解除でき、テーブル末尾の単独<br>は除去される', async ({ app }) => {
        await app.page.evaluate(() => {
            setMarkdown('テスト文字列');
            const p = document.querySelector('#editor p');
            const range = document.createRange();
            range.selectNodeContents(p);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        });

        // ハイライト適用
        await app.helpers.clickToolbarButton('highlightBtn');
        await app.page.waitForTimeout(100);
        expect(await app.page.evaluate(() => document.querySelector('#editor mark')?.textContent)).toBe('テスト文字列');
        expect(await app.page.evaluate(() => getMarkdown())).toContain('==テスト文字列==');

        // ハイライト解除（カーソルを mark 内に置いて再クリック）
        await app.page.evaluate(() => {
            const mark = document.querySelector('#editor mark');
            const range = document.createRange();
            range.selectNodeContents(mark);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        });
        await app.helpers.clickToolbarButton('highlightBtn');
        await app.page.waitForTimeout(100);
        expect(await app.page.evaluate(() => document.querySelectorAll('#editor mark').length)).toBe(0);

        // 上付き・下付きボタン
        await app.helpers.clickToolbarButton('supBtn');
        await app.page.waitForTimeout(100);
        expect(await app.page.evaluate(() => document.querySelector('#editor sup')?.textContent)).toBe('テスト文字列');

        await app.page.evaluate(() => {
            const sup = document.querySelector('#editor sup');
            const range = document.createRange();
            range.selectNodeContents(sup);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
        });
        await app.helpers.clickToolbarButton('supBtn');
        await app.helpers.clickToolbarButton('subBtn');
        await app.page.waitForTimeout(100);
        expect(await app.page.evaluate(() => document.querySelector('#editor sub')?.textContent)).toBe('テスト文字列');

        // テーブルセル末尾の単独 <br> は除去され、途中の <br> は保持される
        const tableMd = await app.page.evaluate(() => {
            const ed = document.getElementById('editor');
            ed.innerHTML = '<table><thead><tr><th>列1</th><th>列2</th></tr></thead><tbody><tr><td>1行目<br>2行目</td><td>データ<br></td></tr></tbody></table>';
            return getMarkdown();
        });
        expect(tableMd).toContain('1行目<br>2行目');
        expect(tableMd).not.toContain('データ<br>');
        expect(tableMd).toContain('| データ |');
    });
});

test.describe('通常コピー（Cmd/Ctrl+C）でのリッチテキスト（HTML）+ プレーンテキスト同時コピー', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
    });

    test('通常の copy イベントで UI 部品を除いたライトテーマ HTML とプレーンテキストが両方セットされる', async ({ app }) => {
        const md = [
            '---',
            'title: メタデータ',
            '---',
            '',
            '# 見出しテスト',
            '',
            'ここは==ハイライト==です。',
            '',
            '> [!TIP]',
            '> コールアウト本文',
            '',
            '- [x] 完了タスク',
            '- [ ] 未完了タスク',
            '',
            '```js',
            'const x = 1;',
            '```',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(200);

        const captured = await app.page.evaluate(() => {
            const editorEl = document.getElementById('editor');
            const range = document.createRange();
            range.selectNodeContents(editorEl);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);

            const store = {};
            const evt = new Event('copy', { bubbles: true, cancelable: true });
            Object.defineProperty(evt, 'clipboardData', {
                value: {
                    setData(type, val) { store[type] = val; },
                },
            });
            editorEl.dispatchEvent(evt);
            return { prevented: evt.defaultPrevented, store };
        });

        expect(captured.prevented).toBe(true);
        const html = captured.store['text/html'] || '';
        const plain = captured.store['text/plain'] || '';

        // UI 部品・メタブロックが含まれないこと
        expect(html).not.toContain('code-copy-btn');
        expect(html).not.toContain('line-numbers-gutter');
        expect(html).not.toContain('callout-type-select');
        expect(html).not.toContain('frontmatter-block');
        expect(html).not.toContain('<select');

        // 変換・スタイル適用が行われていること
        expect(html).toContain('💡 Tip');
        expect(html).toContain('☑ ');
        expect(html).toContain('☐ ');
        expect(html).toContain('background-color:#fff3a3');
        expect(plain).toContain('const x = 1;');
        expect(plain).toContain('見出しテスト');
        expect(plain).toContain('コールアウト本文');
        expect(plain).not.toContain('Copy');
    });

    test('セル内改行とハイライトを含むテーブルを矩形選択コピーして貼り付けても行が分裂せず装飾が保持される', async ({ app }) => {
        const md = [
            '| 列1 | 列2 | 列3 |',
            '| --- | --- | --- |',
            '| データ | データ<br><br>aaa ==ffdf== dfd | データ |',
            '| ==データ== | データ | データ |',
        ].join('\n');

        await app.page.evaluate((src) => setMarkdown(src), md);
        await app.page.waitForTimeout(150);

        // 表の全セルを矩形選択
        const firstCell = app.page.locator('#editor table tr').first().locator('th, td').first();
        const lastCell = app.page.locator('#editor table tr').last().locator('th, td').last();
        const box1 = await firstCell.boundingBox();
        const box2 = await lastCell.boundingBox();
        await app.page.mouse.move(box1.x + 10, box1.y + 10);
        await app.page.mouse.down();
        await app.page.mouse.move(box2.x + 10, box2.y + 10, { steps: 5 });
        await app.page.mouse.up();
        await app.page.waitForTimeout(100);

        // 矩形選択時の通常 copy イベントを発火して text/html と text/plain を取得
        const copied = await app.page.evaluate(() => {
            const store = {};
            const evt = new Event('copy', { bubbles: true, cancelable: true });
            Object.defineProperty(evt, 'clipboardData', {
                value: {
                    setData(type, val) { store[type] = val; },
                },
            });
            document.dispatchEvent(evt);
            return { html: store['text/html'] || '', plainText: store['text/plain'] || '' };
        });

        expect(copied.html).toContain('<table');
        expect(copied.html).toContain('<br>');
        expect(copied.html).toContain('background-color:#fff3a3');
        expect(copied.plainText).toContain('"データ\n\naaa ffdf dfd"');

        // エディタをクリアして HTML テーブル貼り付け
        await app.helpers.clearEditor();
        await app.page.evaluate(({ html, plainText }) => {
            const editorEl = document.getElementById('editor');
            editorEl.focus();
            const evt = new Event('paste', { bubbles: true, cancelable: true });
            Object.defineProperty(evt, 'clipboardData', {
                value: {
                    items: [],
                    getData(type) {
                        if (type === 'text/html') return html;
                        if (type === 'text/plain') return plainText;
                        return '';
                    },
                },
            });
            editorEl.dispatchEvent(evt);
        }, copied);
        await app.page.waitForTimeout(150);

        const pastedTable = await app.page.evaluate(() => {
            const table = document.querySelector('#editor table');
            if (!table) return null;
            const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
            return {
                rowCount: bodyRows.length,
                row1Col2Html: bodyRows[0]?.children[1]?.innerHTML || '',
                row2Col1Mark: bodyRows[1]?.children[0]?.querySelector('mark')?.textContent || '',
            };
        });

        expect(pastedTable).toBeTruthy();
        expect(pastedTable.rowCount).toBe(2);
        expect(pastedTable.row1Col2Html).toContain('<br>');
        expect(pastedTable.row1Col2Html).toContain('<mark>ffdf</mark>');
        expect(pastedTable.row2Col1Mark).toBe('データ');
    });
});
