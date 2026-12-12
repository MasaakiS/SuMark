// @ts-check
/**
 * 20-monkey-test.spec.js
 * シード付きモンキーテスト（ファジング）
 *
 * 既存機能と v2.0.0 新機能（アウトライン・スラッシュコマンド・ソース切替・
 * ダークモード・クイックオープン・コールアウト・Frontmatter・外部変更検知・
 * セッション復元・タブ操作・テーブル等）をランダムに連続操作し、
 * 例外・クラッシュ・表の入れ子・Markdown変換破綻が起きないことを検証する。
 *
 * 環境変数でカスタマイズ可能:
 *   MONKEY_SEED=12345 MONKEY_STEPS=100 npm run test:e2e -- test/playwright/20-monkey-test.spec.js
 */
const { test, expect } = require('./fixtures');

/**
 * 再現可能な疑似乱数生成器（Mulberry32）
 */
function createRng(seed) {
    let a = seed >>> 0;
    return function next() {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
}

const DEFAULT_SEEDS = process.env.MONKEY_SEED
    ? [parseInt(process.env.MONKEY_SEED, 10) || 42]
    : [101, 2026, 7777];

const STEPS_PER_SEED = parseInt(process.env.MONKEY_STEPS || '80', 10);

test.describe('モンキーテスト（ランダム連続操作）', () => {
    for (const seed of DEFAULT_SEEDS) {
        test(`seed=${seed} で ${STEPS_PER_SEED} ステップのランダム操作を実行してもエラーや構造破綻が起きない`, async ({ app }) => {
            test.setTimeout(120000);

            const rng = createRng(seed);
            const pageErrors = [];
            const actionLog = [];

            app.page.on('pageerror', (err) => {
                pageErrors.push(String(err && err.stack ? err.stack : err));
            });

            await app.helpers.clearEditor();

            // ブラウザモードのファイルモックを用意（外部変更・履歴オープンを安全に叩くため）
            await app.page.evaluate(() => {
                window.__mockFiles = {
                    '/monkey/doc1.md': '# Doc 1\n\n> [!NOTE]\n> Monkey test note\n',
                    '/monkey/doc2.md': '---\ntitle: Monkey\n---\n\n## Section\n\n- item 1\n',
                };
                window.__mockMtimes = {
                    '/monkey/doc1.md': 1000,
                    '/monkey/doc2.md': 1000,
                };
                window.__mockGetFileMtime = async (p) => window.__mockMtimes[p];
                readTextFile = async (p) => window.__mockFiles[p] || '# Mock\n';
                writeTextFile = async () => {};
            });

            const sampleTexts = [
                'こんにちは世界 ',
                'Hello SuMark ',
                '**太字テスト** ',
                '`inline_code` ',
                '# 見出しテスト',
                '## サブ見出し',
                '- 箇条書き項目',
                '1. 番号リスト',
                '[] タスク項目',
                '> 引用テキスト',
                '> [!WARNING] 警告メモ',
                '---',
                '特殊文字 <>&"\' 日本語テスト ',
            ];

            const safeToolbarIds = [
                'boldBtn', 'italicBtn', 'strikeBtn', 'codeBtn',
                'h1Btn', 'h2Btn', 'h3Btn',
                'ulBtn', 'olBtn', 'taskBtn',
                'tableBtn', 'codeBlockBtn', 'quoteBtn', 'calloutBtn',
                'toggleBtn', 'hrBtn', 'frontmatterBtn',
                'dateBtn', 'timeBtn', 'tocBtn',
                'undoBtn', 'redoBtn',
                'outlineBtn', 'themeBtn', 'sourceModeBtn',
            ];

            const actions = [
                {
                    name: 'typeText',
                    run: async () => {
                        const text = pick(rng, sampleTexts);
                        const isSource = await app.page.evaluate(() => typeof isSourceModeActive === 'function' && isSourceModeActive());
                        if (isSource) {
                            await app.page.locator('#sourceEditor').focus();
                            await app.page.keyboard.insertText(text + '\n');
                        } else {
                            await app.helpers.focusEditor();
                            await app.page.keyboard.insertText(text);
                        }
                        return `type("${text.slice(0, 16)}")`;
                    },
                },
                {
                    name: 'pressKey',
                    run: async () => {
                        const key = pick(rng, ['Enter', 'Backspace', 'Tab', 'Shift+Tab', 'ArrowUp', 'ArrowDown', 'Escape']);
                        await app.page.keyboard.press(key);
                        return `key(${key})`;
                    },
                },
                {
                    name: 'clickToolbar',
                    run: async () => {
                        const id = pick(rng, safeToolbarIds);
                        const btn = app.page.locator(`#${id}`);
                        const isDisabled = await btn.isDisabled();
                        if (!isDisabled) {
                            await btn.click({ timeout: 2000 });
                            return `toolbar(#${id})`;
                        }
                        return `toolbar-skip-disabled(#${id})`;
                    },
                },
                {
                    name: 'slashCommand',
                    run: async () => {
                        const isSource = await app.page.evaluate(() => typeof isSourceModeActive === 'function' && isSourceModeActive());
                        if (isSource) return 'slash-skip-source';
                        await app.helpers.focusEditor();
                        await app.page.keyboard.press('Enter');
                        const query = pick(rng, ['/h2', '/callout', '/toggle', '/hr', '/date', '/']);
                        await app.page.keyboard.type(query);
                        await app.page.waitForTimeout(60);
                        if (rng() > 0.3) {
                            await app.page.keyboard.press('Enter');
                            return `slash-exec(${query})`;
                        } else {
                            await app.page.keyboard.press('Escape');
                            return `slash-esc(${query})`;
                        }
                    },
                },
                {
                    name: 'toggleSourceShortcut',
                    run: async () => {
                        const shortcut = process.platform === 'darwin' ? 'Meta+/' : 'Control+/';
                        await app.page.keyboard.press(shortcut);
                        return 'shortcut(sourceMode)';
                    },
                },
                {
                    name: 'quickOpenCycle',
                    run: async () => {
                        await app.page.evaluate(async () => {
                            await addRecentFile('/monkey/doc1.md');
                            await addRecentFile('/monkey/doc2.md');
                        });
                        const shortcut = process.platform === 'darwin' ? 'Meta+Shift+O' : 'Control+Shift+O';
                        await app.page.keyboard.press(shortcut);
                        await app.page.waitForTimeout(80);
                        if (await app.page.locator('#quickOpenOverlay').isVisible()) {
                            await app.page.fill('#quickOpenInput', pick(rng, ['doc', '1', '']));
                            if (rng() > 0.5) {
                                await app.page.keyboard.press('Enter');
                                return 'quickOpen(enter)';
                            } else {
                                await app.page.keyboard.press('Escape');
                                return 'quickOpen(esc)';
                            }
                        }
                        return 'quickOpen(noop)';
                    },
                },
                {
                    name: 'findDialogCycle',
                    run: async () => {
                        const isSource = await app.page.evaluate(() => typeof isSourceModeActive === 'function' && isSourceModeActive());
                        if (isSource) return 'find-skip-source';
                        await app.helpers.clickToolbarButton('searchBtn');
                        await app.page.waitForTimeout(60);
                        if (await app.page.locator('#findDialog').isVisible()) {
                            await app.page.fill('#findInput', pick(rng, ['テスト', '見出し', 'a']));
                            await app.page.keyboard.press('Escape');
                            return 'findDialog(search+esc)';
                        }
                        return 'findDialog(noop)';
                    },
                },
                {
                    name: 'tabOperation',
                    run: async () => {
                        return await app.page.evaluate(async () => {
                            if (tabs.length < 4 && Math.random() > 0.4) {
                                createTab(null, '無題', '<p><br></p>');
                                return `tab(create,count=${tabs.length})`;
                            }
                            const target = tabs[Math.floor(Math.random() * tabs.length)];
                            if (target) {
                                switchTab(target.id);
                                return `tab(switch,id=${target.id})`;
                            }
                            return 'tab(noop)';
                        });
                    },
                },
                {
                    name: 'outlineClick',
                    run: async () => {
                        const sidebarVisible = await app.page.locator('#outlineSidebar').isVisible();
                        if (!sidebarVisible) {
                            await app.page.evaluate(() => setOutlineVisible(true, false));
                            return 'outline(open)';
                        }
                        const items = app.page.locator('#outlineList .outline-item');
                        const count = await items.count();
                        if (count > 0) {
                            const idx = Math.floor(rng() * count);
                            await items.nth(idx).click({ timeout: 2000 }).catch(() => {});
                            return `outline(click=${idx})`;
                        }
                        return 'outline(empty)';
                    },
                },
                {
                    name: 'calloutAndFrontmatterEdit',
                    run: async () => {
                        return await app.page.evaluate(() => {
                            const select = document.querySelector('#editor blockquote.callout .callout-type-select');
                            if (select) {
                                const vals = ['note', 'tip', 'important', 'warning', 'caution'];
                                select.value = vals[Math.floor(Math.random() * vals.length)];
                                select.dispatchEvent(new Event('change', { bubbles: true }));
                                return `callout-change(${select.value})`;
                            }
                            const fmTa = document.querySelector('#editor details.frontmatter-block .frontmatter-textarea');
                            if (fmTa) {
                                fmTa.value = 'title: Updated\ntags:\n  - monkey';
                                fmTa.dispatchEvent(new Event('input', { bubbles: true }));
                                return 'frontmatter-edit';
                            }
                            return 'ext-edit(none)';
                        });
                    },
                },
                {
                    name: 'sessionAndWatcher',
                    run: async () => {
                        return await app.page.evaluate(async () => {
                            if (typeof saveSessionSnapshot === 'function') {
                                await saveSessionSnapshot();
                            }
                            const tab = getActiveTab();
                            if (tab && tab.filePath && window.__mockMtimes[tab.filePath]) {
                                window.__mockMtimes[tab.filePath] += 1000;
                                await checkActiveTabExternalChange();
                                dismissActiveTabExternalChange();
                                return 'session+watcher(checked)';
                            }
                            return 'session(saved)';
                        });
                    },
                },
            ];

            /**
             * モーダル（テーブル挿入ダイアログやクイックオープン等）が開いていれば
             * ランダムに OK / キャンセル / Esc で操作して進行を継続する
             */
            async function handleOpenModalIfAny() {
                const modalOverlay = app.page.locator('#modalOverlay');
                if (await modalOverlay.isVisible()) {
                    if (rng() > 0.4) {
                        await app.page.locator('#modalOk').click({ timeout: 2000 }).catch(() => {});
                        return 'modal(ok)';
                    } else {
                        await app.page.locator('#modalCancel').click({ timeout: 2000 }).catch(() => {});
                        return 'modal(cancel)';
                    }
                }
                const quickOpen = app.page.locator('#quickOpenOverlay');
                if (await quickOpen.isVisible()) {
                    await app.page.keyboard.press('Escape');
                    return 'quickOpen(close)';
                }
                return null;
            }

            for (let step = 1; step <= STEPS_PER_SEED; step++) {
                const modalAction = await handleOpenModalIfAny();
                if (modalAction) {
                    actionLog.push(`#${step}: ${modalAction}`);
                    continue;
                }
                const action = pick(rng, actions);
                const detail = await action.run();
                actionLog.push(`#${step}: ${detail}`);

                // 10ステップごとに不変条件をチェック
                if (step % 10 === 0 || step === STEPS_PER_SEED) {
                    const invariants = await app.page.evaluate(() => {
                        const nestedTables = document.querySelectorAll('#editor table table').length;
                        const tabCount = typeof tabs !== 'undefined' ? tabs.length : 0;
                        const errorBannerEl = document.querySelector('[data-banner-type="error"]');
                        let mdOk = true;
                        let mdErr = null;
                        try {
                            const md = getMarkdown();
                            if (typeof md !== 'string') mdOk = false;
                        } catch (e) {
                            mdOk = false;
                            mdErr = String(e);
                        }
                        return {
                            nestedTables,
                            tabCount,
                            hasErrorBanner: !!errorBannerEl,
                            errorBannerText: errorBannerEl ? errorBannerEl.textContent : '',
                            mdOk,
                            mdErr,
                        };
                    });

                    expect(pageErrors, `seed=${seed} step=${step} までの操作:\n${actionLog.join('\n')}`).toEqual([]);
                    expect(invariants.nestedTables, `入れ子テーブルが発生 (seed=${seed}, step=${step})`).toBe(0);
                    expect(invariants.tabCount, `タブが0件になった (seed=${seed}, step=${step})`).toBeGreaterThanOrEqual(1);
                    expect(invariants.hasErrorBanner, `エラーバナー表示: ${invariants.errorBannerText} (seed=${seed}, step=${step})`).toBe(false);
                    expect(invariants.mdOk, `getMarkdown() 失敗: ${invariants.mdErr} (seed=${seed}, step=${step})`).toBe(true);
                }
            }

            // 最終チェック: WYSIWYG へ戻して getMarkdown → setMarkdown の往復が例外なく通ること
            await app.page.evaluate(() => {
                if (typeof setSourceMode === 'function') setSourceMode(false);
                const md = getMarkdown();
                setMarkdown(md);
            });
            await app.page.waitForTimeout(100);

            expect(pageErrors, `最終チェックで pageerror 発生 (seed=${seed}):\n${actionLog.join('\n')}`).toEqual([]);
        });
    }
});
