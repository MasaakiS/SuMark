const { test, expect } = require('./fixtures');

test.describe('画像パス解決・クロスOS・ネットワーク・エラー表示', () => {
    test('normalizeFilePath が UNC / Windows / macOS の file:// URL を正しく正規化する', async ({ app }) => {
        const results = await app.page.evaluate(() => ({
            uncShort: normalizeFilePath('file://server/share/docs/readme.md'),
            uncLong: normalizeFilePath('file:////server/share/docs/readme.md'),
            uncBackslash: normalizeFilePath('\\\\server\\share\\docs\\readme.md'),
            winFileUrl: normalizeFilePath('file:///C:/Users/test/doc.md'),
            posixFileUrl: normalizeFilePath('file:///Users/test/doc.md'),
        }));

        expect(results.uncShort).toBe('//server/share/docs/readme.md');
        expect(results.uncLong).toBe('//server/share/docs/readme.md');
        expect(results.uncBackslash).toBe('//server/share/docs/readme.md');
        expect(results.winFileUrl).toBe('C:/Users/test/doc.md');
        expect(results.posixFileUrl).toBe('/Users/test/doc.md');
    });

    test('resolveAbsoluteImagePath が各 OS・UNC・../・<...> を正しく解決する', async ({ app }) => {
        const results = await app.page.evaluate(() => ({
            posixParent: resolveAbsoluteImagePath('/Users/a/docs/sub', '../shared/pic.png'),
            posixDot: resolveAbsoluteImagePath('/Users/a/docs', './.assets/pic.png'),
            winParent: resolveAbsoluteImagePath('C:\\Users\\a\\docs\\sub', '..\\shared\\pic.png'),
            uncParent: resolveAbsoluteImagePath('\\\\nas01\\team\\docs\\sub', '../images/a.png'),
            uncClamp: resolveAbsoluteImagePath('\\\\nas01\\team\\docs', '../../../../images/a.png'),
            angleSpace: resolveAbsoluteImagePath('/Users/a/docs', '<images/my photo.png>'),
            absWin: resolveAbsoluteImagePath('/Users/a/docs', 'D:\\imgs\\x.png'),
            absPosix: resolveAbsoluteImagePath('C:/docs', '/var/img/y.png'),
            fileUrl: resolveAbsoluteImagePath('/Users/a/docs', 'file:///C:/img/z.png'),
        }));

        expect(results.posixParent).toBe('/Users/a/docs/shared/pic.png');
        expect(results.posixDot).toBe('/Users/a/docs/.assets/pic.png');
        expect(results.winParent).toBe('C:/Users/a/docs/shared/pic.png');
        expect(results.uncParent).toBe('//nas01/team/docs/images/a.png');
        expect(results.uncClamp).toBe('//nas01/team/images/a.png');
        expect(results.angleSpace).toBe('/Users/a/docs/images/my photo.png');
        expect(results.absWin).toBe('D:/imgs/x.png');
        expect(results.absPosix).toBe('/var/img/y.png');
        expect(results.fileUrl).toBe('C:/img/z.png');
    });

    test('各種 Markdown 画像記法が DOM 一元解決され、元パスが保存時に維持される', async ({ app }) => {
        const result = await app.page.evaluate(() => {
            const origTauri = window.__TAURI__;
            const origConvert = convertFileSrc;
            window.__TAURI__ = { core: {} };
            convertFileSrc = (p) => 'http://asset.localhost/' + encodeURIComponent(p);

            try {
                const md = [
                    '![rel](images/a.png)',
                    '',
                    '![parent](../shared/b.png)',
                    '',
                    '![space](<images/my photo.png>)',
                    '',
                    '![titled](images/c.png "キャプション")',
                    '',
                    '![ref][img1]',
                    '',
                    "[img1]: images/ref.png",
                    '',
                    "<img src='images/html.png' alt='html' width='200'>",
                ].join('\n');

                setMarkdown(md, { baseFilePath: 'C:\\work\\docs\\note.md' });

                const imgs = Array.from(editor.querySelectorAll('img')).map((img) => ({
                    alt: img.getAttribute('alt'),
                    src: img.getAttribute('src'),
                    origSrc: img.getAttribute('data-orig-src'),
                    resolvedPath: img.getAttribute('data-resolved-path'),
                }));
                const roundtrip = getMarkdown();
                return { imgs, roundtrip };
            } finally {
                window.__TAURI__ = origTauri;
                convertFileSrc = origConvert;
            }
        });

        expect(result.imgs.length).toBe(6);
        expect(result.imgs[0].resolvedPath).toBe('C:/work/docs/images/a.png');
        expect(result.imgs[1].resolvedPath).toBe('C:/work/shared/b.png');
        expect(result.imgs[2].resolvedPath).toBe('C:/work/docs/images/my photo.png');
        expect(result.imgs[3].resolvedPath).toBe('C:/work/docs/images/c.png');
        expect(result.imgs[4].resolvedPath).toBe('C:/work/docs/images/ref.png');
        expect(result.imgs[5].resolvedPath).toBe('C:/work/docs/images/html.png');

        // 元の相対パス・../・タイトル・width が http://asset.localhost/ にならず保持されること
        expect(result.roundtrip).not.toContain('asset.localhost');
        expect(result.roundtrip).toContain('![rel](images/a.png)');
        expect(result.roundtrip).toContain('![parent](../shared/b.png)');
        expect(result.roundtrip).toContain('![space](images/my%20photo.png)');
        expect(result.roundtrip).toContain('![titled](images/c.png "キャプション")');
        expect(result.roundtrip).toContain('![ref](images/ref.png)');
        expect(result.roundtrip).toContain('<img src="images/html.png" alt="html" width="200">');
    });

    test('resolveImagesForSave が Windows の http://asset.localhost/ と括弧入りファイル名を相対パスへ戻せる', async ({ app }) => {
        const saved = await app.page.evaluate(async () => {
            const md = [
                '![win](http://asset.localhost/C%3A%2Fdocs%2Fimages%2F%E3%82%B9%E3%82%AF%E3%82%B7%E3%83%A7%20(1).png)',
                '<img src="http://asset.localhost/C%3A%2Fdocs%2Fimages%2Fphoto.png" alt="p" width="300">',
            ].join('\n');
            return await resolveImagesForSave(md, 'C:\\docs\\sample.md');
        });

        expect(saved).toContain('![win](images/スクショ (1).png)');
        expect(saved).toContain('<img src="images/photo.png" alt="p" width="300">');
    });

    test('UNC 画像が asset 読み込み失敗時に Rust read_image_file の blob: URL で復旧し、保存時に元パスを維持する', async ({ app }) => {
        // 1x1 赤 PNG Base64
        const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

        const result = await app.page.evaluate(async (b64) => {
            const origTauri = window.__TAURI__;
            const origInvoke = invoke;
            const origConvert = convertFileSrc;
            let invokedPath = null;

            window.__TAURI__ = { core: {} };
            convertFileSrc = () => '/nonexistent-asset-trigger-404.png';
            invoke = async (cmd, args) => {
                if (cmd === 'read_image_file') {
                    invokedPath = args.path;
                    return { ok: true, mimeType: 'image/png', base64: b64 };
                }
                return null;
            };

            try {
                setMarkdown('![共有画像](images/share.png)', {
                    baseFilePath: '\\\\fileserver\\team\\docs\\spec.md',
                });

                // フォールバックと画像描画の完了を待機
                await new Promise((resolve) => {
                    const start = Date.now();
                    const timer = setInterval(() => {
                        const img = editor.querySelector('img');
                        if ((img && img.src.startsWith('blob:') && img.complete && img.naturalWidth > 0) || Date.now() - start > 3000) {
                            clearInterval(timer);
                            resolve();
                        }
                    }, 30);
                });

                const img = editor.querySelector('img');
                return {
                    invokedPath,
                    hasImg: !!img,
                    src: img ? img.getAttribute('src') : null,
                    naturalWidth: img ? img.naturalWidth : 0,
                    origSrc: img ? img.getAttribute('data-orig-src') : null,
                    markdown: getMarkdown(),
                };
            } finally {
                window.__TAURI__ = origTauri;
                invoke = origInvoke;
                convertFileSrc = origConvert;
            }
        }, pngBase64);

        expect(result.invokedPath).toBe('//fileserver/team/docs/images/share.png');
        expect(result.hasImg).toBe(true);
        expect(result.src).toMatch(/^blob:/);
        expect(result.naturalWidth).toBe(1);
        expect(result.origSrc).toBe('images/share.png');
        expect(result.markdown).toBe('![共有画像](images/share.png)');
    });

    test('カバーできない境界（外部URL・UNC権限エラー・ネットワーク切断・ファイル不在）で原因別エラーを表示する', async ({ app }) => {
        const cases = await app.page.evaluate(async () => {
            const origTauri = window.__TAURI__;
            const origInvoke = invoke;
            const origConvert = convertFileSrc;

            async function runCase(md, baseFilePath, mockErrorCode) {
                window.__TAURI__ = { core: {} };
                convertFileSrc = () => '/trigger-error-404.png';
                invoke = async (cmd) => {
                    if (cmd === 'read_image_file') {
                        return { ok: false, errorCode: mockErrorCode, errorMessage: 'mock error' };
                    }
                    return null;
                };

                setMarkdown(md, { baseFilePath });

                await new Promise((resolve) => {
                    const start = Date.now();
                    const timer = setInterval(() => {
                        if (editor.querySelector('.img-error-container') || Date.now() - start > 3000) {
                            clearInterval(timer);
                            resolve();
                        }
                    }, 30);
                });

                const container = editor.querySelector('.img-error-container');
                const reason = container ? container.querySelector('.img-error-reason')?.textContent : null;
                const srcText = container ? container.querySelector('.img-error-src')?.textContent : null;
                const roundtrip = getMarkdown();
                return { reason, srcText, roundtrip };
            }

            try {
                const webErr = await runCase('![社内画像](https://invalid.local.example/private.png)', '/Users/a/doc.md', null);
                const uncPerm = await runCase('![権限なし](images/secret.png)', '\\\\nas\\share\\doc.md', 'permission_denied');
                const uncNet = await runCase('![切断](images/off.png)', '\\\\nas\\share\\doc.md', 'network_error');
                const localMissing = await runCase('![不在](images/missing.png)', '/Users/a/doc.md', 'not_found');
                return { webErr, uncPerm, uncNet, localMissing };
            } finally {
                window.__TAURI__ = origTauri;
                invoke = origInvoke;
                convertFileSrc = origConvert;
            }
        });

        expect(cases.webErr.reason).toContain('外部ネットワーク上の画像を読み込めませんでした');
        expect(cases.webErr.roundtrip).toBe('![社内画像](https://invalid.local.example/private.png)');

        expect(cases.uncPerm.reason).toContain('ネットワーク共有の画像へのアクセス権限がありません');
        expect(cases.uncPerm.roundtrip).toBe('![権限なし](images/secret.png)');

        expect(cases.uncNet.reason).toContain('ネットワーク共有に接続できません');
        expect(cases.uncNet.roundtrip).toBe('![切断](images/off.png)');

        expect(cases.localMissing.reason).toContain('指定されたパスに画像ファイルが見つかりません');
        expect(cases.localMissing.roundtrip).toBe('![不在](images/missing.png)');
    });

    test('旧バージョンで混入した http://asset.localhost/ パスを同一フォルダから赤枠付きで復元し、保存時に相対パスへ修復する', async ({ app }) => {
        const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

        const result = await app.page.evaluate(async (b64) => {
            const origTauri = window.__TAURI__;
            const origInvoke = invoke;
            const origShowWarn = showWarn;
            const triedPaths = [];
            const warnMessages = [];

            window.__TAURI__ = { core: {} };
            showWarn = (msg) => { warnMessages.push(msg); };
            invoke = async (cmd, args) => {
                if (cmd === 'read_image_file') {
                    triedPaths.push(args.path);
                    // 元の別VDIパスはアクセス拒否
                    if (args.path.startsWith('//ProANF-5fc3')) {
                        return { ok: false, errorCode: 'permission_denied', errorMessage: 'Access is denied' };
                    }
                    // 現在の共有フォルダ直下の同名ファイルは存在
                    if (args.path === '//FSS-2c5c/OnKJ-vol001/work/20261216_移行対応/image 1.png') {
                        return { ok: true, mimeType: 'image/png', base64: b64 };
                    }
                    return { ok: false, errorCode: 'not_found', errorMessage: 'Not found' };
                }
                return null;
            };

            try {
                const brokenUrl = 'http://asset.localhost/%2F%2FProANF-5fc3.example.net%2Fshare%2FDownloads%2F20261216_%E7%A7%BB%E8%A1%8C%E5%AF%BE%E5%BF%9C%2Fimage%201.png';
                setMarkdown(`![image.png](${brokenUrl})`, {
                    baseFilePath: '\\\\FSS-2c5c\\OnKJ-vol001\\work\\20261216_移行対応\\doc.md',
                });

                await new Promise((resolve) => {
                    const start = Date.now();
                    const timer = setInterval(() => {
                        const img = editor.querySelector('img.img-path-recovered');
                        if ((img && img.src.startsWith('blob:') && img.complete && img.naturalWidth > 0) || Date.now() - start > 3000) {
                            clearInterval(timer);
                            resolve();
                        }
                    }, 30);
                });

                // デバウンス通知（300ms）を待機
                await new Promise((r) => setTimeout(r, 400));

                const img = editor.querySelector('img');
                const beforeClear = {
                    hasRecoveredClass: img ? img.classList.contains('img-path-recovered') : false,
                    dataPathRecovered: img ? img.getAttribute('data-path-recovered') : null,
                    origSrc: img ? img.getAttribute('data-orig-src') : null,
                    resolvedPath: img ? img.getAttribute('data-resolved-path') : null,
                    title: img ? img.getAttribute('title') : null,
                    naturalWidth: img ? img.naturalWidth : 0,
                    markdown: getMarkdown(),
                };

                // 保存完了時のマーカー解除を確認
                clearRecoveredImageMarkers(editor);
                const afterClear = {
                    hasRecoveredClass: img ? img.classList.contains('img-path-recovered') : false,
                    title: img ? img.getAttribute('title') : null,
                };

                return { triedPaths, warnMessages, beforeClear, afterClear };
            } finally {
                window.__TAURI__ = origTauri;
                invoke = origInvoke;
                showWarn = origShowWarn;
            }
        }, pngBase64);

        expect(result.beforeClear.hasRecoveredClass).toBe(true);
        expect(result.beforeClear.dataPathRecovered).toBe('1');
        expect(result.beforeClear.naturalWidth).toBe(1);
        expect(result.beforeClear.origSrc).toBe('image%201.png');
        expect(result.beforeClear.resolvedPath).toBe('//FSS-2c5c/OnKJ-vol001/work/20261216_移行対応/image 1.png');
        expect(result.beforeClear.title).toContain('旧形式の画像パスを同一フォルダから復元表示しています');
        // ツールチップ文字列が Markdown title として混入せず、相対パスのみに修復されること
        expect(result.beforeClear.markdown).toBe('![image.png](image%201.png)');
        expect(result.warnMessages.some((m) => m.includes('1 件を同一フォルダから復元表示しました'))).toBe(true);

        // 保存後の赤枠・ツールチップ解除
        expect(result.afterClear.hasRecoveredClass).toBe(false);
        expect(result.afterClear.title).toBeNull();
    });

    test('サブフォルダ構成（images/pic.png 等）の壊れた asset URL はサブフォルダ側を優先して復元する', async ({ app }) => {
        const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

        const result = await app.page.evaluate(async (b64) => {
            const origTauri = window.__TAURI__;
            const origInvoke = invoke;
            const origShowWarn = showWarn;
            window.__TAURI__ = { core: {} };
            showWarn = () => {};
            invoke = async (cmd, args) => {
                if (cmd === 'read_image_file') {
                    if (args.path === 'D:/moved/project/images/pic.png') {
                        return { ok: true, mimeType: 'image/png', base64: b64 };
                    }
                    return { ok: false, errorCode: 'not_found', errorMessage: 'Not found' };
                }
                return null;
            };

            try {
                setMarkdown('<img src="http://asset.localhost/C%3A%2Fold%2Fproject%2Fimages%2Fpic.png" alt="図" width="320">', {
                    baseFilePath: 'D:\\moved\\project\\readme.md',
                });

                await new Promise((resolve) => {
                    const start = Date.now();
                    const timer = setInterval(() => {
                        const img = editor.querySelector('img.img-path-recovered');
                        if ((img && img.src.startsWith('blob:') && img.complete && img.naturalWidth > 0) || Date.now() - start > 3000) {
                            clearInterval(timer);
                            resolve();
                        }
                    }, 30);
                });

                const img = editor.querySelector('img');
                return {
                    origSrc: img ? img.getAttribute('data-orig-src') : null,
                    resolvedPath: img ? img.getAttribute('data-resolved-path') : null,
                    markdown: getMarkdown(),
                };
            } finally {
                window.__TAURI__ = origTauri;
                invoke = origInvoke;
                showWarn = origShowWarn;
            }
        }, pngBase64);

        expect(result.origSrc).toBe('images/pic.png');
        expect(result.resolvedPath).toBe('D:/moved/project/images/pic.png');
        expect(result.markdown).toBe('<img src="images/pic.png" alt="図" width="320">');
    });
});
