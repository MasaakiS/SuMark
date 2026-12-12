/**
 * SuMark セッション復元 & 自動バックアップモジュール (sessionRecovery.js)
 *
 * 開いているタブ一覧と未保存の下書きを AppLocalData（recovery/）へ自動退避し、
 * 次回起動時に前回の作業状態を自動復元する。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const SESSION_DATA_PATH = 'recovery/session.json';
const SESSION_DRAFT_DIR = 'recovery/drafts/';
const SESSION_STORAGE_KEY = 'sumark_session_v1';
const SESSION_DRAFT_STORAGE_PREFIX = 'sumark_draft_v1_';
const SESSION_SAVE_DEBOUNCE_MS = 1200;

let sessionSaveTimer = null;
let isRestoringSession = false;
let sessionSaveInFlight = false;
let sessionSaveQueued = false;
let sessionShutdownFinalized = false;

/**
 * アプリデータファイルを読み込む（Tauri: AppLocalData / ブラウザ: localStorage）
 */
async function readRecoveryFile(relPath, storageKey) {
    try {
        if (window.__TAURI__ && typeof invoke === 'function') {
            return await invoke('read_app_data_file', { relPath });
        }
        if (typeof localStorage !== 'undefined') {
            return localStorage.getItem(storageKey);
        }
    } catch (err) {
        console.warn('[SessionRecovery] 読み込み失敗:', relPath, err);
    }
    return null;
}

/**
 * アプリデータファイルを書き込む
 */
async function writeRecoveryFile(relPath, storageKey, content) {
    try {
        if (window.__TAURI__ && typeof invoke === 'function') {
            await invoke('write_app_data_file', { relPath, content });
            return true;
        }
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(storageKey, content);
            return true;
        }
    } catch (err) {
        console.warn('[SessionRecovery] 書き込み失敗:', relPath, err);
    }
    return false;
}

/**
 * アプリデータファイルを削除する
 */
async function deleteRecoveryFile(relPath, storageKey) {
    try {
        if (window.__TAURI__ && typeof invoke === 'function') {
            await invoke('delete_app_data_file', { relPath });
            return true;
        }
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(storageKey);
            return true;
        }
    } catch (err) {
        console.warn('[SessionRecovery] 削除失敗:', relPath, err);
    }
    return false;
}

/**
 * タブに安定した下書きキーを付与・取得
 */
function ensureTabDraftKey(tab) {
    if (!tab) return null;
    if (!tab.draftKey || !/^[a-zA-Z0-9_-]+$/.test(tab.draftKey)) {
        tab.draftKey = 'draft_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    }
    return tab.draftKey;
}

/**
 * 下書きキーから保存先パスと localStorage キーを生成
 */
function getDraftLocations(draftKey) {
    const safeKey = String(draftKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
    return {
        relPath: SESSION_DRAFT_DIR + safeKey + '.md',
        storageKey: SESSION_DRAFT_STORAGE_PREFIX + safeKey,
    };
}

/**
 * タブの現在の Markdown を安全に取得
 */
function extractTabMarkdownForBackup(tab) {
    if (!tab) return '';
    if (typeof activeTabId !== 'undefined' && tab.id === activeTabId && typeof getMarkdown === 'function') {
        const md = getMarkdown();
        tab.lastMarkdownSnapshot = md;
        return md;
    }
    if (typeof tab.lastMarkdownSnapshot === 'string') {
        return tab.lastMarkdownSnapshot;
    }
    if (tab.content && typeof turndownService !== 'undefined' && turndownService) {
        try {
            const temp = document.createElement('div');
            temp.innerHTML = tab.content;
            temp.querySelectorAll('.code-block-toolbar, .line-numbers-gutter, .toc-delete-btn, .toggle-delete-btn, .image-resize-handle, .image-copy-btn').forEach(el => el.remove());
            return turndownService.turndown(temp);
        } catch (err) {
            console.warn('[SessionRecovery] 非アクティブタブのMarkdown変換に失敗:', err);
        }
    }
    return '';
}

/**
 * タブが空の無題タブかどうか判定
 */
function isEmptyUntitledTab(tab, markdown) {
    if (!tab || tab.filePath) return false;
    if (tab.isModified) {
        return !String(markdown || '').trim();
    }
    return !String(markdown || '').trim();
}

/**
 * 指定タブの下書きバックアップを削除
 */
async function clearTabDraft(tab) {
    if (!tab || !tab.draftKey) return;
    const { relPath, storageKey } = getDraftLocations(tab.draftKey);
    await deleteRecoveryFile(relPath, storageKey);
}

/**
 * 現在の全タブのセッション状態と未保存下書きを保存
 * @param {{ excludeUnsavedDrafts?: boolean }} options
 */
async function saveSessionSnapshot(options = {}) {
    if (isRestoringSession) return;
    if (sessionShutdownFinalized && !options.excludeUnsavedDrafts) return;
    if (typeof tabs === 'undefined' || !Array.isArray(tabs)) return;

    if (options.excludeUnsavedDrafts) {
        if (sessionSaveTimer) {
            clearTimeout(sessionSaveTimer);
            sessionSaveTimer = null;
        }
        sessionShutdownFinalized = true;
    }

    if (sessionSaveInFlight) {
        sessionSaveQueued = true;
        return;
    }

    sessionSaveInFlight = true;
    try {
        const { excludeUnsavedDrafts = false } = options;

        // アクティブタブのスクロール位置と変更状態を最新化
        const activeTab = typeof getActiveTab === 'function' ? getActiveTab() : null;
        if (activeTab && typeof editor !== 'undefined' && editor) {
            if (typeof ensureTabUnsavedState === 'function') {
                ensureTabUnsavedState(activeTab, { renderOnChange: false });
            }
            if (editor.parentElement) {
                activeTab.scrollTop = editor.parentElement.scrollTop;
            }
        }

        const serializedTabs = [];
        let serializedActiveIndex = 0;

        for (let i = 0; i < tabs.length; i++) {
            const tab = tabs[i];
            if (!tab) continue;

            const draftKey = ensureTabDraftKey(tab);
            const isModified = !!tab.isModified;
            const markdown = isModified ? extractTabMarkdownForBackup(tab) : '';

            // 破棄終了時は未保存下書きを削除し、無題タブはセッションに含めない
            if (excludeUnsavedDrafts && isModified) {
                await clearTabDraft(tab);
                if (!tab.filePath) {
                    continue;
                }
                if (tab.id === activeTabId) {
                    serializedActiveIndex = serializedTabs.length;
                }
                serializedTabs.push({
                    draftKey,
                    filePath: tab.filePath,
                    title: tab.title || '無題',
                    isModified: false,
                    hasDraft: false,
                    scrollTop: tab.scrollTop || 0,
                });
                continue;
            }

            // 中身のない無題タブは保存しない（ただし他タブが0件なら空セッションになる）
            if (!tab.filePath && isEmptyUntitledTab(tab, markdown)) {
                await clearTabDraft(tab);
                continue;
            }

            let hasDraft = false;
            if (isModified) {
                const { relPath, storageKey } = getDraftLocations(draftKey);
                const ok = await writeRecoveryFile(relPath, storageKey, markdown);
                hasDraft = ok;
            } else {
                // 未変更タブは古い下書きが残っていれば削除
                await clearTabDraft(tab);
            }

            if (tab.id === activeTabId) {
                serializedActiveIndex = serializedTabs.length;
            }

            serializedTabs.push({
                draftKey,
                filePath: tab.filePath || null,
                title: tab.title || '無題',
                isModified: isModified && hasDraft,
                hasDraft,
                scrollTop: tab.scrollTop || 0,
            });
        }

        const payload = {
            version: 1,
            savedAt: Date.now(),
            activeTabIndex: serializedTabs.length > 0
                ? Math.min(serializedActiveIndex, serializedTabs.length - 1)
                : 0,
            tabs: serializedTabs,
        };

        await writeRecoveryFile(SESSION_DATA_PATH, SESSION_STORAGE_KEY, JSON.stringify(payload, null, 2));
    } finally {
        sessionSaveInFlight = false;
        if (sessionSaveQueued) {
            sessionSaveQueued = false;
            saveSessionSnapshot();
        }
    }
}

/**
 * デバウンス付きでセッション保存をスケジュール
 */
function scheduleSessionSave(delayMs = SESSION_SAVE_DEBOUNCE_MS) {
    if (isRestoringSession || sessionShutdownFinalized) return;
    if (sessionSaveTimer) {
        clearTimeout(sessionSaveTimer);
    }
    sessionSaveTimer = setTimeout(() => {
        sessionSaveTimer = null;
        saveSessionSnapshot();
    }, delayMs);
}

/**
 * セッション情報と下書きをすべてクリア（テスト・リセット用）
 */
async function clearSavedSession() {
    const raw = await readRecoveryFile(SESSION_DATA_PATH, SESSION_STORAGE_KEY);
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.tabs)) {
                for (const t of parsed.tabs) {
                    if (t && t.draftKey) {
                        const { relPath, storageKey } = getDraftLocations(t.draftKey);
                        await deleteRecoveryFile(relPath, storageKey);
                    }
                }
            }
        } catch (e) { /* ignore */ }
    }
    await deleteRecoveryFile(SESSION_DATA_PATH, SESSION_STORAGE_KEY);
}

/**
 * 下書き Markdown に既存ファイルと同様の前処理を適用
 */
function prepareDraftMarkdown(rawMarkdown, filePath) {
    let contents = String(rawMarkdown || '');
    if (filePath && typeof resolveRelativeImages === 'function') {
        const normalized = typeof normalizeFilePath === 'function' ? normalizeFilePath(filePath) : filePath;
        const lastSlash = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
        if (lastSlash > 0) {
            const fileDir = normalized.substring(0, lastSlash);
            contents = resolveRelativeImages(contents, fileDir);
        }
    }
    contents = contents.replace(/^(\s*[-*+]\s+\[[ xX]\])([^\s]|$)/gm, '$1 $2');
    contents = contents.replace(/^(\s*[-*+]\s+\[[ xX]\])\s*$/gm, '$1 \u200B');
    return contents;
}

/**
 * 起動時に前回のセッションと未保存下書きを自動復元する
 * @returns {Promise<{ restoredTabs: number, restoredDrafts: number }>}
 */
async function restoreSessionOnStartup() {
    const summary = { restoredTabs: 0, restoredDrafts: 0 };

    const raw = await readRecoveryFile(SESSION_DATA_PATH, SESSION_STORAGE_KEY);
    if (!raw) return summary;

    let session;
    try {
        session = JSON.parse(raw);
    } catch (err) {
        console.warn('[SessionRecovery] session.json の解析に失敗:', err);
        return summary;
    }

    if (!session || !Array.isArray(session.tabs) || session.tabs.length === 0) {
        return summary;
    }

    isRestoringSession = true;
    try {
        const initialEmptyTab = (tabs.length === 1 && !tabs[0].filePath && !tabs[0].isModified)
            ? tabs[0]
            : null;
        const restoredTabList = [];

        for (const entry of session.tabs) {
            if (!entry || typeof entry !== 'object') continue;

            const normalizedPath = entry.filePath
                ? (typeof normalizeFilePath === 'function' ? normalizeFilePath(entry.filePath) : entry.filePath)
                : null;

            // ケース1: 未保存の下書きがあるタブ
            if (entry.hasDraft && entry.draftKey) {
                const { relPath, storageKey } = getDraftLocations(entry.draftKey);
                const draftMarkdown = await readRecoveryFile(relPath, storageKey);
                if (draftMarkdown !== null) {
                    const prepared = prepareDraftMarkdown(draftMarkdown, normalizedPath);
                    const title = entry.title || (normalizedPath ? normalizedPath.split('/').pop() : '無題');
                    const tab = createTab(normalizedPath, title, '<p><br></p>');
                    tab.draftKey = entry.draftKey;
                    setMarkdown(prepared);
                    tab.content = editor.innerHTML;
                    tab.lastMarkdownSnapshot = draftMarkdown;
                    tab.isModified = true;
                    tab.scrollTop = entry.scrollTop || 0;

                    if (normalizedPath && typeof recordTabFileMtime === 'function') {
                        await recordTabFileMtime(tab);
                    }

                    restoredTabList.push(tab);
                    summary.restoredTabs++;
                    summary.restoredDrafts++;
                    continue;
                }
            }

            // ケース2: 保存済みの既存ファイルタブ
            if (normalizedPath) {
                try {
                    if (window.__TAURI__ && typeof exists === 'function') {
                        const fileExists = await exists(normalizedPath);
                        if (!fileExists) {
                            console.warn('[SessionRecovery] ファイルが見つからないためスキップ:', normalizedPath);
                            continue;
                        }
                    }

                    const contents = typeof readAndPrepareMarkdownFile === 'function'
                        ? await readAndPrepareMarkdownFile(normalizedPath)
                        : await readTextFile(normalizedPath);

                    const title = normalizedPath.split('/').pop().split('\\').pop() || entry.title || '無題';
                    const tab = createTab(normalizedPath, title, '<p><br></p>');
                    if (entry.draftKey) tab.draftKey = entry.draftKey;
                    setMarkdown(contents);
                    tab.content = editor.innerHTML;
                    tab.isModified = false;
                    tab.scrollTop = entry.scrollTop || 0;

                    if (typeof recordTabFileMtime === 'function') {
                        await recordTabFileMtime(tab);
                    }

                    restoredTabList.push(tab);
                    summary.restoredTabs++;
                } catch (err) {
                    console.warn('[SessionRecovery] 既存ファイルの復元に失敗:', normalizedPath, err);
                }
            }
        }

        // 1件以上復元できたら初期の空「無題」タブを除去
        if (restoredTabList.length > 0 && initialEmptyTab) {
            const idx = tabs.findIndex(t => t.id === initialEmptyTab.id);
            if (idx !== -1) {
                tabs.splice(idx, 1);
            }
        }

        if (restoredTabList.length > 0) {
            const targetIdx = typeof session.activeTabIndex === 'number'
                ? Math.max(0, Math.min(session.activeTabIndex, restoredTabList.length - 1))
                : 0;
            const targetTab = restoredTabList[targetIdx];
            if (targetTab && typeof switchTab === 'function') {
                switchTab(targetTab.id);
                if (editor && editor.parentElement && targetTab.scrollTop) {
                    editor.parentElement.scrollTop = targetTab.scrollTop;
                }
            }
            if (typeof renderTabs === 'function') renderTabs();
            if (typeof updateStatusBar === 'function') updateStatusBar();

            if (summary.restoredDrafts > 0 && typeof showWarn === 'function') {
                showWarn('前回のセッション（未保存の下書きを含む）を復元しました');
            }
        }
    } finally {
        isRestoringSession = false;
    }

    return summary;
}

/**
 * セッション自動バックアップの初期化
 */
function initSessionRecovery() {
    sessionShutdownFinalized = false;
    window.addEventListener('beforeunload', () => {
        if (!window.__TAURI__ && !isRestoringSession && !sessionShutdownFinalized) {
            // ブラウザモードでは localStorage への同期退避をベストエフォートで行う
            saveSessionSnapshot();
        }
    });
}

// グローバル公開（テスト・他モジュール連携用）
if (typeof window !== 'undefined') {
    window.saveSessionSnapshot = saveSessionSnapshot;
    window.scheduleSessionSave = scheduleSessionSave;
    window.restoreSessionOnStartup = restoreSessionOnStartup;
    window.clearTabDraft = clearTabDraft;
    window.clearSavedSession = clearSavedSession;
    window.initSessionRecovery = initSessionRecovery;
}
