// =====================================================
// SuMark - Tauri 実アプリ連携セルフテストモジュール
// =====================================================
// 環境変数 SUMARK_SELFTEST=1 が設定された起動時のみ実行される。
// 通常起動時は get_selftest_config が null を返すため何もしない。

(function () {
    const runtimeErrors = [];
    const MAX_RECORDED_ERRORS = 20;

    function recordRuntimeError(source, message) {
        if (runtimeErrors.length >= MAX_RECORDED_ERRORS) return;
        runtimeErrors.push({
            source,
            message: String(message || ''),
            timestamp: new Date().toISOString()
        });
    }

    window.addEventListener('error', (event) => {
        const msg = event.error ? (event.error.stack || event.error.message) : event.message;
        recordRuntimeError('window.error', msg);
    });

    window.addEventListener('unhandledrejection', (event) => {
        const reason = event.reason;
        const msg = reason && reason.stack ? reason.stack : String(reason);
        recordRuntimeError('unhandledrejection', msg);
    });

    function joinPath(baseDir, ...parts) {
        const useBackslash = baseDir.includes('\\') && !baseDir.includes('/');
        const sep = useBackslash ? '\\' : '/';
        let result = baseDir.replace(/[\\/]+$/, '');
        for (const part of parts) {
            const clean = String(part).replace(/^[\\/]+/, '').replace(/[\\/]+$/, '');
            if (clean) {
                result += sep + clean;
            }
        }
        return result;
    }

    async function waitForCondition(predicate, timeoutMs = 5000, intervalMs = 100) {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            try {
                if (await predicate()) return true;
            } catch (_) {
                // ignore and retry
            }
            await new Promise((r) => setTimeout(r, intervalMs));
        }
        return false;
    }

    function waitForImageElement(img, timeoutMs = 5000) {
        return new Promise((resolve) => {
            if (img.complete && img.naturalWidth > 0) {
                resolve({ ok: true, width: img.naturalWidth, height: img.naturalHeight });
                return;
            }
            let settled = false;
            const done = (result) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(result);
            };
            const timer = setTimeout(() => {
                done({
                    ok: false,
                    reason: `Image load timeout (src=${img.getAttribute('src')}, complete=${img.complete}, naturalWidth=${img.naturalWidth})`
                });
            }, timeoutMs);

            img.addEventListener('load', () => {
                done({ ok: img.naturalWidth > 0, width: img.naturalWidth, height: img.naturalHeight });
            }, { once: true });
            img.addEventListener('error', () => {
                done({ ok: false, reason: `Image load error (src=${img.getAttribute('src')})` });
            }, { once: true });
        });
    }

    async function runCase(results, name, fn) {
        const start = Date.now();
        try {
            const detail = await fn();
            results.push({
                name,
                passed: true,
                durationMs: Date.now() - start,
                detail: detail || 'OK'
            });
        } catch (err) {
            results.push({
                name,
                passed: false,
                durationMs: Date.now() - start,
                detail: err && err.message ? err.message : String(err)
            });
        }
    }

    async function runTauriSelfTestIfEnabled() {
        if (!window.__TAURI__ || !window.__TAURI__.core || !window.__TAURI__.core.invoke) {
            return;
        }

        let config = null;
        try {
            config = await window.__TAURI__.core.invoke('get_selftest_config');
        } catch (_) {
            return;
        }

        if (!config || !config.enabled) {
            return;
        }

        const results = [];
        const startedAt = new Date().toISOString();

        try {
            // 1. Tauri ブリッジ初期化確認
            await runCase(results, 'tauri_bridge_initialized', async () => {
                const t = window.__TAURI__;
                const required = [
                    ['core.invoke', t.core && typeof t.core.invoke === 'function'],
                    ['core.convertFileSrc', t.core && typeof t.core.convertFileSrc === 'function'],
                    ['dialog.open', t.dialog && typeof t.dialog.open === 'function'],
                    ['dialog.save', t.dialog && typeof t.dialog.save === 'function'],
                    ['fs.readTextFile', t.fs && typeof t.fs.readTextFile === 'function'],
                    ['fs.writeTextFile', t.fs && typeof t.fs.writeTextFile === 'function'],
                    ['fs.readFile', t.fs && typeof t.fs.readFile === 'function'],
                    ['fs.mkdir', t.fs && typeof t.fs.mkdir === 'function'],
                    ['fs.exists', t.fs && typeof t.fs.exists === 'function'],
                    ['opener.openUrl', t.opener && typeof t.opener.openUrl === 'function'],
                    ['app.getName', t.app && typeof t.app.getName === 'function'],
                    ['app.getVersion', t.app && typeof t.app.getVersion === 'function'],
                    ['event.listen', t.event && typeof t.event.listen === 'function'],
                    ['webviewWindow.getCurrentWebviewWindow', t.webviewWindow && typeof t.webviewWindow.getCurrentWebviewWindow === 'function']
                ];
                const missing = required.filter(([, ok]) => !ok).map(([key]) => key);
                if (missing.length > 0) {
                    throw new Error(`Missing Tauri APIs: ${missing.join(', ')}`);
                }
                return `All ${required.length} Tauri APIs available`;
            });

            // 2. アプリ名・バージョン・ウィンドウタイトル権限確認
            await runCase(results, 'window_title_version', async () => {
                const appName = await window.__TAURI__.app.getName();
                const appVersion = await window.__TAURI__.app.getVersion();
                const expectedTitle = `${appName} v${appVersion}`;
                const ok = await waitForCondition(() => document.title === expectedTitle, 3000, 50);
                if (!ok) {
                    throw new Error(`Expected document.title="${expectedTitle}", got "${document.title}"`);
                }
                return `title="${document.title}"`;
            });

            // 3. Rust 日付・時刻コマンド IPC 疎通確認
            await runCase(results, 'rust_datetime_commands', async () => {
                const date = await invoke('get_current_date');
                const time = await invoke('get_current_time');
                const datetime = await invoke('get_current_datetime');
                if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                    throw new Error(`Invalid date format: "${date}"`);
                }
                if (!/^\d{2}:\d{2}:\d{2}$/.test(time)) {
                    throw new Error(`Invalid time format: "${time}"`);
                }
                if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(datetime)) {
                    throw new Error(`Invalid datetime format: "${datetime}"`);
                }
                return `date=${date}, time=${time}, datetime=${datetime}`;
            });

            // 4. 起動引数（get_initial_files）による初期ファイルオープン確認
            await runCase(results, 'initial_file_opened', async () => {
                if (!config.initialFile) {
                    throw new Error('SUMARK_SELFTEST_INITIAL_FILE is not configured');
                }
                const opened = await waitForCondition(() => {
                    return editor && (editor.innerText || '').includes('SuMark SelfTest Initial');
                }, 5000, 100);
                if (!opened) {
                    throw new Error(`Initial file was not opened in editor (text="${(editor && editor.innerText || '').slice(0, 120)}")`);
                }
                const remaining = await invoke('get_initial_files');
                if (!Array.isArray(remaining) || remaining.length !== 0) {
                    throw new Error(`Expected get_initial_files to be cleared, got ${JSON.stringify(remaining)}`);
                }
                return `Opened initial file and verified get_initial_files cleared`;
            });

            // 5. 日本語・スペース含むパスでの FS 読み書き＆タブ表示ラウンドトリップ
            await runCase(results, 'fs_japanese_space_path_roundtrip', async () => {
                if (!config.workDir) {
                    throw new Error('SUMARK_SELFTEST_DIR is not configured');
                }
                const subDir = joinPath(config.workDir, 'サブ テスト');
                await createDir(subDir, { recursive: true });
                const mdPath = joinPath(subDir, '日本語 ドキュメント.md');
                const content = '# Windows テスト見出し\n\n日本語とスペースを含むパスの保存確認。\n';
                await writeTextFile(mdPath, content);

                const fileExists = await exists(mdPath);
                if (!fileExists) {
                    throw new Error(`Written file does not exist: ${mdPath}`);
                }
                const readBack = await readTextFile(mdPath);
                if (readBack !== content) {
                    throw new Error(`Read content mismatch: expected "${content}", got "${readBack}"`);
                }

                await openFileFromPath(mdPath);
                const visible = await waitForCondition(() => {
                    return editor && (editor.innerText || '').includes('Windows テスト見出し');
                }, 3000, 50);
                if (!visible) {
                    throw new Error('Opened Japanese-path markdown was not rendered in editor');
                }
                return `Verified mkdir/write/exists/read/open at ${mdPath}`;
            });

            // 6. assetProtocol（convertFileSrc）による実 PNG 読み込み確認
            await runCase(results, 'asset_protocol_image_load', async () => {
                const imgPath = joinPath(config.workDir, 'images', 'sample.png');
                const assetUrl = convertFileSrc(imgPath);
                if (!assetUrl || (!assetUrl.startsWith('asset://') && !assetUrl.startsWith('http://asset.localhost/') && !assetUrl.startsWith('https://asset.localhost/'))) {
                    throw new Error(`Unexpected convertFileSrc URL: ${assetUrl}`);
                }

                const img = document.createElement('img');
                img.style.position = 'fixed';
                img.style.left = '-9999px';
                img.src = assetUrl;
                document.body.appendChild(img);
                try {
                    const res = await waitForImageElement(img, 5000);
                    if (!res.ok) {
                        throw new Error(res.reason || `Image failed to load: ${assetUrl}`);
                    }
                    return `Loaded ${assetUrl} (${res.width}x${res.height})`;
                } finally {
                    img.remove();
                }
            });

            // 7. 相対画像リンクを含む Markdown の実オープン＆画像表示確認
            await runCase(results, 'relative_image_markdown_open', async () => {
                const mdWithImgPath = joinPath(config.workDir, 'with-image.md');
                await writeTextFile(mdWithImgPath, '# 画像テスト\n\n![テスト画像](images/sample.png)\n');
                await openFileFromPath(mdWithImgPath);

                const imgEl = editor.querySelector('img');
                if (!imgEl) {
                    throw new Error('No <img> element found after opening markdown with relative image');
                }
                const res = await waitForImageElement(imgEl, 5000);
                if (!res.ok) {
                    throw new Error(res.reason || 'Relative image failed to load in editor');
                }
                return `Rendered relative image (${res.width}x${res.height}, src=${imgEl.getAttribute('src')})`;
            });

            // 8. クリップボード画像コピーコマンド（arboard）疎通確認
            await runCase(results, 'clipboard_image_command', async () => {
                // 1x1 赤 PNG
                const sampleBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
                await invoke('copy_image_to_clipboard', { imageData: sampleBase64 });
                return 'copy_image_to_clipboard succeeded';
            });

            // 9. 未保存終了確認ダイアログフロー（キャンセル動作）
            await runCase(results, 'close_confirmation_dialog_flow', async () => {
                if (typeof window.requestAppClose !== 'function') {
                    throw new Error('window.requestAppClose is not defined');
                }
                const activeTab = typeof getActiveTab === 'function' ? getActiveTab() : null;
                if (!activeTab) {
                    throw new Error('No active tab available');
                }
                activeTab.isModified = true;

                const closePromise = window.requestAppClose();
                const shown = await waitForCondition(() => {
                    const overlay = document.getElementById('modalOverlay');
                    return overlay && overlay.style.display === 'flex';
                }, 3000, 50);

                if (!shown) {
                    throw new Error('App close confirmation modal did not appear');
                }

                const cancelBtn = document.getElementById('modalCancel');
                if (!cancelBtn) {
                    throw new Error('#modalCancel button not found');
                }
                cancelBtn.click();
                await closePromise;

                const overlay = document.getElementById('modalOverlay');
                if (overlay && overlay.style.display !== 'none') {
                    throw new Error('App close confirmation modal did not close after cancel');
                }
                activeTab.isModified = false;
                return 'Close confirmation modal shown and cancelled cleanly';
            });

            // 10. 未捕捉ランタイムエラーが 0 件であること
            await runCase(results, 'no_runtime_errors', async () => {
                if (runtimeErrors.length > 0) {
                    throw new Error(`Captured ${runtimeErrors.length} runtime error(s): ${JSON.stringify(runtimeErrors)}`);
                }
                return '0 runtime errors';
            });
        } catch (fatalErr) {
            results.push({
                name: 'selftest_fatal',
                passed: false,
                durationMs: 0,
                detail: fatalErr && fatalErr.stack ? fatalErr.stack : String(fatalErr)
            });
        }

        const failedCount = results.filter((r) => !r.passed).length;
        const report = {
            startedAt,
            finishedAt: new Date().toISOString(),
            platform: navigator.platform || 'unknown',
            userAgent: navigator.userAgent || 'unknown',
            totalCount: results.length,
            passedCount: results.length - failedCount,
            failedCount,
            passed: failedCount === 0,
            results,
            runtimeErrors
        };

        try {
            await window.__TAURI__.core.invoke('finish_selftest', {
                reportJson: JSON.stringify(report, null, 2),
                exitCode: failedCount === 0 ? 0 : 1
            });
        } catch (finishErr) {
            console.error('[SELFTEST] finish_selftest failed:', finishErr);
        }
    }

    window.runTauriSelfTestIfEnabled = runTauriSelfTestIfEnabled;
})();
