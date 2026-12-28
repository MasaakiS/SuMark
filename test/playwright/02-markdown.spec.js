// @ts-check
const { test, expect } = require('./fixtures');

test.describe('Markdown 自動変換テスト', () => {
    test.beforeEach(async ({ app }) => {
        await app.helpers.clearEditor();
    });

    test.describe('見出し変換', () => {
        test('# から h1 に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('# Heading 1');
            await app.helpers.wait(800);

            const hasH1 = await app.helpers.editorContainsTag('h1');
            expect(hasH1).toBe(true);
        });

        test('## から h2 に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('## Heading 2');
            await app.helpers.wait(800);

            const hasH2 = await app.helpers.editorContainsTag('h2');
            expect(hasH2).toBe(true);
        });

        test('### から h3 に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('### Heading 3');
            await app.helpers.wait(800);

            const hasH3 = await app.helpers.editorContainsTag('h3');
            expect(hasH3).toBe(true);
        });

        test('###### まで（h6）対応している', async ({ app }) => {
            await app.helpers.typeInEditor('###### Heading 6');
            await app.helpers.wait(800);

            const hasH6 = await app.helpers.editorContainsTag('h6');
            expect(hasH6).toBe(true);
        });

        test('最下行の見出しで改行すると新しい段落のカーソル位置までスクロール追従する', async ({ app }) => {
            // エディタのスクロール領域を超える長文の末尾に見出しを配置
            const lines = Array.from({ length: 45 }, (_, i) => `ダミー行 ${i + 1}`);
            lines.push('# 最下行の見出し');
            await app.page.evaluate((md) => {
                setMarkdown(md);
                const h1 = document.querySelector('#editor h1');
                const container = document.getElementById('editor').parentElement;
                // 見出しが画面最下端ギリギリに見える位置へスクロール
                const h1Rect = h1.getBoundingClientRect();
                const cRect = container.getBoundingClientRect();
                container.scrollTop += (h1Rect.bottom - cRect.bottom);
                // 見出し末尾へカーソルを置く（スクロールを動かさず直接設定）
                const sel = window.getSelection();
                const range = document.createRange();
                range.selectNodeContents(h1);
                range.collapse(false);
                sel.removeAllRanges();
                sel.addRange(range);
                document.getElementById('editor').focus();
            }, lines.join('\n\n'));

            await app.page.keyboard.press('Enter');
            await app.page.waitForTimeout(100);

            const visibility = await app.page.evaluate(() => {
                const container = document.getElementById('editor').parentElement;
                const cRect = container.getBoundingClientRect();
                const h1 = document.querySelector('#editor h1');
                const newP = h1 ? h1.nextElementSibling : null;
                const pRect = newP ? newP.getBoundingClientRect() : null;
                return {
                    hasNewP: !!(newP && newP.tagName === 'P'),
                    containerBottom: cRect.bottom,
                    pBottom: pRect ? pRect.bottom : null,
                };
            });

            expect(visibility.hasNewP).toBe(true);
            expect(visibility.pBottom).not.toBeNull();
            expect(visibility.pBottom).toBeLessThanOrEqual(visibility.containerBottom);
        });

        test('最下行のコードブロック内で Enter 改行を続けるとスクロールが追従する', async ({ app }) => {
            const lines = Array.from({ length: 45 }, (_, i) => `ダミー行 ${i + 1}`);
            lines.push('```js\nconst a = 1;\n```');
            await app.page.evaluate((md) => {
                setMarkdown(md);
                const pre = document.querySelector('#editor pre');
                const code = pre.querySelector('code');
                const container = document.getElementById('editor').parentElement;
                const preRect = pre.getBoundingClientRect();
                const cRect = container.getBoundingClientRect();
                container.scrollTop += (preRect.bottom - cRect.bottom);
                setCaretCharacterOffset(code, code.textContent.length);
                document.getElementById('editor').focus();
            }, lines.join('\n\n'));

            const beforeScrollTop = await app.page.evaluate(() => document.getElementById('editor').parentElement.scrollTop);
            await app.page.keyboard.press('Enter');
            await app.page.keyboard.press('Enter');
            await app.page.waitForTimeout(100);

            const afterState = await app.page.evaluate(() => {
                const container = document.getElementById('editor').parentElement;
                const pre = document.querySelector('#editor pre');
                return {
                    scrollTop: container.scrollTop,
                    preBottom: pre.getBoundingClientRect().bottom,
                    containerBottom: container.getBoundingClientRect().bottom,
                };
            });

            expect(afterState.scrollTop).toBeGreaterThan(beforeScrollTop);
            expect(afterState.preBottom).toBeLessThanOrEqual(afterState.containerBottom);
        });
    });

    test.describe('リスト変換', () => {
        test('- から ul > li に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('- List item');
            await app.helpers.wait(800);

            const hasUl = await app.helpers.editorContainsTag('ul');
            const hasLi = await app.helpers.editorContainsTag('li');
            expect(hasUl).toBe(true);
            expect(hasLi).toBe(true);
        });

        test('* から ul > li に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('* List item');
            await app.helpers.wait(800);

            const hasUl = await app.helpers.editorContainsTag('ul');
            expect(hasUl).toBe(true);
        });

        test('1. から ol > li に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('1. Numbered item');
            await app.helpers.wait(800);

            const hasOl = await app.helpers.editorContainsTag('ol');
            const hasLi = await app.helpers.editorContainsTag('li');
            expect(hasOl).toBe(true);
            expect(hasLi).toBe(true);
        });

        test('[] からタスクリストに変換される', async ({ app }) => {
            await app.helpers.typeInEditor('[] Todo item');
            await app.helpers.wait(800);

            const hasTaskList = await app.helpers.elementExists('#editor ul.contains-task-list');
            expect(hasTaskList).toBe(true);
            const hasCheckbox = await app.helpers.elementExists('#editor input[type="checkbox"]');
            expect(hasCheckbox).toBe(true);
        });

        test('[x] からチェック済みタスクリストに変換される', async ({ app }) => {
            await app.helpers.typeInEditor('[x] Done item');
            await app.helpers.wait(800);

            const hasTaskList = await app.helpers.elementExists('#editor ul.contains-task-list');
            expect(hasTaskList).toBe(true);
            const isChecked = await app.page.locator('#editor input[type="checkbox"]').first().isChecked();
            expect(isChecked).toBe(true);
        });

        test('回帰: ネスト末尾の単独-を含むMarkdown読込で h2 化しない', async ({ app }) => {
            const markdown = '-   1\n    -   2\n        -   3\n            -';

            await app.page.evaluate((md) => {
                if (typeof setMarkdown === 'function') {
                    setMarkdown(md);
                }
            }, markdown);
            await app.helpers.wait(800);

            const h2Count = await app.page.locator('#editor h2').count();
            expect(h2Count).toBe(0);

            const nestedListCount = await app.page.locator('#editor ul ul ul').count();
            expect(nestedListCount).toBeGreaterThan(0);
        });

        test('回帰: タスクリストのチェックボックスと文字の高さが揃い、改行時にカーソルが右側へ配置される', async ({ app }) => {
            await app.helpers.typeInEditor('[] ddddd');
            await app.helpers.wait(400);

            // Enter で 2 行目の空タスク項目を作成
            await app.page.keyboard.press('Enter');
            await app.helpers.wait(200);

            // 改行直後のキャレットが 2 つ目のチェックボックスより右側にあること
            const caretCheck = await app.page.evaluate(() => {
                const items = document.querySelectorAll('#editor li.task-list-item');
                const secondLi = items[1];
                if (!secondLi) return null;
                const cb = secondLi.querySelector('input[type="checkbox"]');
                const cbRect = cb.getBoundingClientRect();
                const sel = window.getSelection();
                const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
                const caretRect = range ? range.getBoundingClientRect() : null;
                return {
                    itemCount: items.length,
                    cbRight: cbRect.right,
                    caretLeft: caretRect ? caretRect.left : -1,
                    inSecondLi: !!(range && secondLi.contains(range.startContainer)),
                    afterCheckbox: !!(range && range.startContainer !== cb && range.startContainer.previousSibling === cb),
                };
            });

            expect(caretCheck).not.toBeNull();
            expect(caretCheck.itemCount).toBe(2);
            expect(caretCheck.inSecondLi).toBe(true);
            expect(caretCheck.afterCheckbox).toBe(true);
            expect(caretCheck.caretLeft).toBeGreaterThanOrEqual(caretCheck.cbRight - 1);

            // 2 行目に文字を入力し、1 行目・2 行目の高さ揃えと先頭位置揃えを検証
            await app.page.keyboard.type('fffff');
            await app.helpers.wait(200);

            const layoutCheck = await app.page.evaluate(() => {
                const items = Array.from(document.querySelectorAll('#editor li.task-list-item'));
                const metrics = items.map(li => {
                    const cb = li.querySelector('input[type="checkbox"]');
                    const cbRect = cb.getBoundingClientRect();
                    const textNode = Array.from(li.childNodes).find(
                        n => n.nodeType === Node.TEXT_NODE && n.textContent.replace(/\u200B/g, '').trim() !== ''
                    );
                    const r = document.createRange();
                    r.selectNodeContents(textNode);
                    const textRect = r.getBoundingClientRect();
                    return {
                        cbHeight: cbRect.height,
                        cbCenterY: cbRect.top + cbRect.height / 2,
                        textCenterY: textRect.top + textRect.height / 2,
                        textLeft: textRect.left,
                    };
                });
                return {
                    metrics,
                    markdown: typeof getMarkdown === 'function' ? getMarkdown() : '',
                };
            });

            // チェックボックスと文字の縦中央の差が 3px 以内であること
            for (const m of layoutCheck.metrics) {
                expect(Math.abs(m.cbCenterY - m.textCenterY)).toBeLessThanOrEqual(1.5);
                // フォーム部品の UA 既定 font-size（約11px）ではなく本文サイズ（約16px）基準であること
                expect(m.cbHeight).toBeGreaterThanOrEqual(15);
            }
            // 1 行目と 2 行目のテキスト開始 X 座標が揃っていること（先頭スペース混入なし）
            expect(Math.abs(layoutCheck.metrics[0].textLeft - layoutCheck.metrics[1].textLeft)).toBeLessThanOrEqual(1);
            // Markdown 出力に ZWSP が混入せず正しく保存されること
            expect(layoutCheck.markdown).toContain('- [ ] ddddd');
            expect(layoutCheck.markdown).toContain('- [ ] fffff');
            expect(layoutCheck.markdown).not.toContain('\u200B');

            // 3 行目（空項目）を作ってさらに Enter を押すとリストから抜けられること
            await app.page.keyboard.press('Enter');
            await app.helpers.wait(100);
            await app.page.keyboard.press('Enter');
            await app.helpers.wait(200);
            const liCountAfterExit = await app.page.locator('#editor li.task-list-item').count();
            expect(liCountAfterExit).toBe(2);
        });

        test('回帰: タスクリストで日本語IME変換確定の1回目Enterでは改行せず、2回目Enterで改行される（WebKit/Chromium両対応）', async ({ app }) => {
            await app.helpers.typeInEditor('[] ');
            await app.helpers.wait(300);

            // 1) macOS WebKit のイベント順序を再現:
            //    compositionstart → テキスト確定 → compositionend が先に発火 → 直後に keydown(Enter) → keyup(Enter)
            const countAfterWebKitConfirm = await app.page.evaluate(() => {
                const ed = document.getElementById('editor');
                const li = ed.querySelector('li.task-list-item');
                ed.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
                li.appendChild(document.createTextNode('日本語タスク'));
                // カーソルをテキスト末尾へ配置
                const r = document.createRange();
                r.selectNodeContents(li);
                r.collapse(false);
                const s = window.getSelection();
                s.removeAllRanges();
                s.addRange(r);

                // WebKit: keydown より先に compositionend が発火する
                ed.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '日本語タスク' }));
                ed.dispatchEvent(new KeyboardEvent('keydown', {
                    key: 'Enter',
                    code: 'Enter',
                    keyCode: 13,
                    which: 13,
                    isComposing: false,
                    bubbles: true,
                    cancelable: true,
                }));
                ed.dispatchEvent(new KeyboardEvent('keyup', {
                    key: 'Enter',
                    code: 'Enter',
                    keyCode: 13,
                    which: 13,
                    bubbles: true,
                }));
                return ed.querySelectorAll('li.task-list-item').length;
            });

            // 1回目のリターン（変換確定）では改行されず1行のままであること
            expect(countAfterWebKitConfirm).toBe(1);

            // 2回目のリターンでは通常どおり新しいタスクリスト行が作成されること
            await app.page.keyboard.press('Enter');
            await app.helpers.wait(150);
            const countAfterSecondEnter = await app.page.locator('#editor li.task-list-item').count();
            expect(countAfterSecondEnter).toBe(2);

            // 2) Chromium のイベント順序（keydown(Enter, isComposing: true) → compositionend）でも同様に1回目は改行せず2回目で改行されること
            const countAfterChromiumConfirm = await app.page.evaluate(() => {
                const ed = document.getElementById('editor');
                const li2 = ed.querySelectorAll('li.task-list-item')[1];
                ed.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
                li2.appendChild(document.createTextNode('二行目'));
                const r = document.createRange();
                r.selectNodeContents(li2);
                r.collapse(false);
                const s = window.getSelection();
                s.removeAllRanges();
                s.addRange(r);

                ed.dispatchEvent(new KeyboardEvent('keydown', {
                    key: 'Enter',
                    code: 'Enter',
                    keyCode: 229,
                    which: 229,
                    isComposing: true,
                    bubbles: true,
                    cancelable: true,
                }));
                ed.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '二行目' }));
                ed.dispatchEvent(new KeyboardEvent('keyup', {
                    key: 'Enter',
                    code: 'Enter',
                    keyCode: 13,
                    which: 13,
                    bubbles: true,
                }));
                return ed.querySelectorAll('li.task-list-item').length;
            });

            expect(countAfterChromiumConfirm).toBe(2);

            await app.page.keyboard.press('Enter');
            await app.helpers.wait(150);
            const countAfterChromiumSecondEnter = await app.page.locator('#editor li.task-list-item').count();
            expect(countAfterChromiumSecondEnter).toBe(3);
        });
    });

    test.describe('装飾変換', () => {
        test('**text** から strong に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('**bold**');
            await app.helpers.wait(800);

            const hasStrong = await app.helpers.editorContainsTag('strong');
            expect(hasStrong).toBe(true);
        });

        test('*text* から em に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('*italic*');
            await app.helpers.wait(800);

            const hasEm = await app.helpers.editorContainsTag('em');
            expect(hasEm).toBe(true);
        });

        test('~~text~~ から del に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('~~strikethrough~~');
            await app.helpers.wait(800);

            const hasDel = await app.helpers.editorContainsTag('del');
            expect(hasDel).toBe(true);
        });

        test('`code` から code に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('`inline code`');
            await app.helpers.wait(800);

            const hasCode = await app.helpers.editorContainsTag('code');
            expect(hasCode).toBe(true);
        });
    });

    test.describe('その他の変換', () => {
        test('> から blockquote に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('> Quote');
            await app.helpers.wait(800);

            const hasBlockquote = await app.helpers.editorContainsTag('blockquote');
            expect(hasBlockquote).toBe(true);
        });

        test('引用入力後の改行で引用が終了する', async ({ app }) => {
            await app.helpers.typeInEditor('> Quote text');
            await app.page.keyboard.press('Enter');
            await app.helpers.wait(800);

            // blockquoteは残っている（内容は保持される）
            const blockquoteElements = await app.page.locator('#editor blockquote');
            const bqCount = await blockquoteElements.count();
            expect(bqCount).toBe(1);

            // 引用の後に新しい段落が挿入されている（カーソルが引用の外に移動）
            const pAfterBq = await app.page.locator('#editor blockquote + p');
            const pCount = await pAfterBq.count();
            expect(pCount).toBeGreaterThan(0);
        });

        test('--- から hr に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('---');
            await app.page.keyboard.press('Enter');
            await app.helpers.wait(800);

            const hasHr = await app.helpers.editorContainsTag('hr');
            expect(hasHr).toBe(true);
        });

        test('画像タグの相対パスを asset:// に変換して表示できる', async ({ app }) => {
            const result = await app.page.evaluate(() => {
                const original = '<img src="images/test.png" alt="test" width="100">';
                // Avoid depending on actual filesystem for this test by mocking converter
                const originalConverter = window.testConvertFileSrc;
                window.testConvertFileSrc = () => 'asset://localhost/%2Fmock%2Fimages%2Ftest.png';
                const converted = resolveRelativeImages(original, '/mock');
                window.testConvertFileSrc = originalConverter;
                return converted;
            });

            expect(result).toContain('asset://localhost/%2Fmock%2Fimages%2Ftest.png');
            expect(result).toContain('src="asset://localhost/%2Fmock%2Fimages%2Ftest.png"');
        });

        test('[text](url) から a に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('[link](https://example.com) ');
            await app.helpers.wait(800);

            const hasA = await app.helpers.editorContainsTag('a');
            expect(hasA).toBe(true);
        });

        test('コードブロックに copy/wrap ボタンが表示される', async ({ app }) => {
            const md = '```js\nconsole.log("hello");\n```';
            await app.page.evaluate((markdown) => {
                if (typeof setMarkdown === 'function') setMarkdown(markdown);
            }, md);
            await app.helpers.wait(800);

            const copyButtons = await app.page.locator('#editor .code-block-toolbar .code-copy-btn').count();
            const wrapButtons = await app.page.locator('#editor .code-block-toolbar .code-wrap-btn').count();

            expect(copyButtons).toBeGreaterThan(0);
            expect(wrapButtons).toBeGreaterThan(0);
        });

        test('コードブロックHTML再構築後も copy/wrap ボタンが動作する', async ({ app }) => {
            const md = '```js\nconsole.log("hello");\n```';
            await app.page.evaluate((markdown) => {
                if (typeof setMarkdown === 'function') setMarkdown(markdown);
            }, md);
            await app.helpers.wait(800);

            await app.page.evaluate(() => {
                const editor = document.getElementById('editor');
                const html = editor.innerHTML;
                // innerHTML の再代入でノードを再生成し、イベント消失状態を再現
                editor.innerHTML = html;

                if (typeof addCopyButtonsToCodeBlocks === 'function') {
                    addCopyButtonsToCodeBlocks();
                }
                if (typeof updateAllLineNumbers === 'function') {
                    updateAllLineNumbers();
                }
            });
            await app.helpers.wait(300);

            const copyButton = app.page.locator('#editor .code-block-toolbar .code-copy-btn').first();
            await copyButton.click();
            await expect(copyButton).toHaveClass(/copied/);

            const wrapButton = app.page.locator('#editor .code-block-toolbar .code-wrap-btn').first();
            const pre = app.page.locator('#editor pre').first();
            await wrapButton.click();
            await expect(pre).toHaveClass(/wrap-enabled/);
        });

        test('コードブロック内でEnterを押すと次の行の先頭に入力できる', async ({ app }) => {
            const md = '```javascript\nconsole.log("hello");\n```';
            await app.page.evaluate((markdown) => window.setMarkdown(markdown), md);
            await app.helpers.wait(800);
            await app.helpers.focusEditor();

            await app.page.evaluate(() => {
                const code = document.querySelector('#editor pre code');
                if (!code) {
                    throw new Error('code block not found');
                }

                const range = document.createRange();
                range.selectNodeContents(code);
                range.collapse(false);

                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
            });

            await app.page.keyboard.press('Enter');
            await app.helpers.wait(300);
            await app.page.keyboard.type('x');
            await app.helpers.wait(300);

            const codeText = await app.page.locator('#editor pre code').innerText();
            expect(codeText).toContain('console.log("hello");\nx');
        });

        test('コードブロック内の選択範囲はEnterで改行に置換される', async ({ app }) => {
            await app.page.evaluate(() => window.setMarkdown('```text\nabc\n```'));
            await app.helpers.wait(800);
            await app.helpers.focusEditor();

            await app.page.evaluate(() => {
                const code = document.querySelector('#editor pre code');
                const text = code.firstChild;
                const range = document.createRange();
                range.setStart(text, 1);
                range.setEnd(text, 2);

                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
            });

            await app.page.keyboard.press('Enter');

            await expect(app.page.locator('#editor pre code')).toHaveText('a\nc');
        });

        test('事前作成HTMLの pre[data-wrap] でも wrap ボタンで折り返しを切り替えできる', async ({ app }) => {
            await app.page.evaluate(() => {
                const editor = document.getElementById('editor');
                editor.innerHTML = '<pre data-wrap="true"><code class="language-js">const longLine = "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz";</code></pre>';

                if (typeof addCopyButtonsToCodeBlocks === 'function') {
                    addCopyButtonsToCodeBlocks();
                }
                if (typeof updateAllLineNumbers === 'function') {
                    updateAllLineNumbers();
                }
                if (typeof restoreCodeWrapStates === 'function') {
                    restoreCodeWrapStates();
                }
            });
            await app.helpers.wait(800);

            const wrapBtn = app.page.locator('#editor .code-block-toolbar .code-wrap-btn').first();
            await expect(wrapBtn).toBeVisible();

            const wrappedBefore = await app.page.locator('#editor pre').first().getAttribute('data-wrap');
            expect(wrappedBefore).toBe('true');

            await wrapBtn.click();
            await app.helpers.wait(150);

            const wrappedAfterOff = await app.page.locator('#editor pre').first().getAttribute('data-wrap');
            expect(wrappedAfterOff).toBe('false');

            await wrapBtn.click();
            await app.helpers.wait(150);

            const state = await app.page.evaluate(() => {
                const pre = document.querySelector('#editor pre');
                const code = pre ? pre.querySelector('code') : null;
                if (!pre || !code) return null;

                const style = window.getComputedStyle(code);
                return {
                    preWrapAttr: pre.getAttribute('data-wrap'),
                    codeWrapAttr: code.getAttribute('data-wrap'),
                    preHasClass: pre.classList.contains('wrap-enabled'),
                    codeHasClass: code.classList.contains('wrap-enabled'),
                    whiteSpace: style.whiteSpace
                };
            });

            expect(state).not.toBeNull();
            expect(state.preWrapAttr).toBe('true');
            expect(state.codeWrapAttr).toBe('true');
            expect(state.preHasClass).toBe(true);
            expect(state.codeHasClass).toBe(true);
            expect(state.whiteSpace).toBe('pre-wrap');
        });

        test('bash コードブロックにシンタックスハイライトが適用される', async ({ app }) => {
            const md = '```bash\n# comment\necho "hello"\n```';
            await app.page.evaluate((markdown) => {
                if (typeof setMarkdown === 'function') setMarkdown(markdown);
            }, md);
            await app.helpers.wait(800);

            const bashClass = await app.page.locator('#editor pre code.language-bash.hljs').count();
            const commentSpan = await app.page.locator('#editor pre code.language-bash .hljs-comment').count();

            expect(bashClass).toBeGreaterThan(0);
            expect(commentSpan).toBeGreaterThan(0);
        });

        test('タスクリスト内のコードブロックヘッダーが全幅で表示される', async ({ app }) => {
            const md = '- [ ] Task item\n\n    ```js\n    console.log("hello");\n    ```';
            await app.page.evaluate((markdown) => {
                if (typeof setMarkdown === 'function') setMarkdown(markdown);
            }, md);
            await app.helpers.wait(800);

            await app.helpers.assertStackedCodeBlockLayout('#editor li:has(input[type="checkbox"])');
        });

        test('コードブロックが末尾にある場合でも編集用段落が確保され、最終行のArrowDownで下に文字入力できる', async ({ app }) => {
            await app.page.evaluate(() => {
                setMarkdown('```js\nconst a = 1;\n```');
            });
            await app.page.waitForTimeout(200);

            // 末尾に編集用 <p> が自動確保されていること
            const lastTag = await app.page.evaluate(() => editor.lastElementChild?.tagName);
            expect(lastTag).toBe('P');

            // 仮に末尾の <p> が消えて <pre> が最後になっても、最終行の ArrowDown で脱出して入力できること
            await app.page.evaluate(() => {
                while (editor.lastElementChild && editor.lastElementChild.tagName !== 'PRE') {
                    editor.lastElementChild.remove();
                }
                const code = editor.querySelector('pre code');
                setCaretCharacterOffset(code, code.textContent.length);
                editor.focus();
            });
            await app.page.keyboard.press('ArrowDown');
            await app.page.keyboard.type('コードブロックの下に入力');
            await app.page.waitForTimeout(150);

            const md = await app.page.evaluate(() => getMarkdown());
            expect(md).toContain('```js\nconst a = 1;\n```');
            expect(md).toContain('コードブロックの下に入力');
        });

        test('連続するコードブロックの1つ目で Shift+Enter または最終行 ArrowDown を押すと間に段落が挿入される', async ({ app }) => {
            // 1. Shift+Enter で間に段落挿入
            await app.page.evaluate(() => {
                setMarkdown('```js\nconst first = 1;\n```\n\n```js\nconst second = 2;\n```');
                const firstCode = document.querySelectorAll('#editor pre code')[0];
                setCaretCharacterOffset(firstCode, 0);
                editor.focus();
            });
            await app.page.keyboard.press('Shift+Enter');
            await app.page.keyboard.type('間のテキスト1');
            await app.page.waitForTimeout(100);

            const md1 = await app.page.evaluate(() => getMarkdown());
            expect(md1).toMatch(/const first = 1;\n```\s+間のテキスト1\s+```js\nconst second = 2;/);

            // 2. 末尾に終端 \n を含む1行コードブロックで先頭にカーソルがある状態から ArrowDown でも間に段落挿入
            await app.page.evaluate(() => {
                setMarkdown('```js\nconst a = 1;\n```\n\n```js\nconst b = 2;\n```');
                const firstCode = document.querySelectorAll('#editor pre code')[0];
                // 末尾に終端改行がある場合を再現
                if (!firstCode.textContent.endsWith('\n')) {
                    firstCode.textContent += '\n';
                }
                setCaretCharacterOffset(firstCode, 0);
                editor.focus();
            });
            await app.page.keyboard.press('ArrowDown');
            await app.page.keyboard.type('間のテキスト2');
            await app.page.waitForTimeout(100);

            const md2 = await app.page.evaluate(() => getMarkdown());
            expect(md2).toMatch(/const a = 1;\n```\s+間のテキスト2\s+```js\nconst b = 2;/);
        });

        test('コードブロック内で Cmd/Ctrl+A を押すとコード本文のみが全選択される', async ({ app }) => {
            await app.page.evaluate(() => {
                setMarkdown('前の段落\n\n```js\nconst x = 1;\nconst y = 2;\n```\n\n後ろの段落');
                const code = document.querySelector('#editor pre code');
                setCaretCharacterOffset(code, 3);
                editor.focus();
            });

            const isMac = process.platform === 'darwin';
            await app.page.keyboard.press(isMac ? 'Meta+a' : 'Control+a');
            await app.page.waitForTimeout(100);

            const selectedText = await app.page.evaluate(() => window.getSelection().toString().trim());
            expect(selectedText).toBe('const x = 1;\nconst y = 2;');
            expect(selectedText).not.toContain('前の段落');
            expect(selectedText).not.toContain('後ろの段落');
        });
    });

    test.describe('数式変換（KaTeX）', () => {
        test('$math$ からインライン数式に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('$E=mc^2$');
            await app.helpers.wait(800);

            const hasMath = await app.helpers.elementExists('.math-inline');
            expect(hasMath).toBe(true);
        });

        test('継承された trust を無効にし、数式出力をサニタイズする', async ({ app }) => {
            const html = await app.page.evaluate(() => {
                Object.defineProperty(Object.prototype, 'trust', {
                    value: true,
                    writable: true,
                    configurable: true,
                });
                try {
                    return renderKatexToString('\\href{https://example.com}{link}', {
                        displayMode: false,
                        throwOnError: false,
                    });
                } finally {
                    delete Object.prototype.trust;
                }
            });

            expect(html).toContain('katex');
            expect(html).toContain('<math');
            expect(html).not.toContain('<a ');
        });

        test('$$math$$ からディスプレイ数式に変換される', async ({ app }) => {
            await app.helpers.typeInEditor('$$\\int_0^1 x^2 dx$$');
            await app.helpers.wait(800);

            const hasMathDisplay = await app.helpers.elementExists('.math-display');
            expect(hasMathDisplay).toBe(true);
            const mathAttr = await app.page.locator('#editor .math-display').first().getAttribute('data-math');
            const normalized = (mathAttr || '').replace(/\s+/g, '');
            expect(normalized).toContain('\\int_0^1x^2dx');
        });

        test('行頭 $ から始まり $$ で終わるブロック数式もレンダリングされる', async ({ app }) => {
            const markdown = '$\n\\int_0^\\infty f(x) dx = \\lim_{n \\to \\infty} \\sum_{i=1}^{n} f(x_i) \\Delta x\n$$';
            await app.page.evaluate(md => window.setMarkdown(md), markdown);
            await app.helpers.wait(800);

            const mathDisplayCount = await app.page.locator('#editor .math-display').count();
            expect(mathDisplayCount).toBe(1);
            const mathAttr = await app.page.locator('#editor .math-display').first().getAttribute('data-math');
            const normalized = (mathAttr || '').replace(/\s+/g, '');
            expect(normalized).toContain('\\int_0^\\infty');
            expect(normalized).toContain('\\Delta');
        });
    });
});
