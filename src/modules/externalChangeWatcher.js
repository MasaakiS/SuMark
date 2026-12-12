/**
 * SuMark 外部変更検知・再読み込み通知モジュール (externalChangeWatcher.js)
 *
 * 開いているファイルが外部ツール（Git / 他エディタ等）で更新・削除されたことを
 * mtime 比較で検知し、非ブロッキングなバナーで再読み込みを提案する。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const EXTERNAL_CHANGE_POLL_INTERVAL_MS = 5000;

let externalChangePollTimer = null;
let externalChangeChecking = false;

/**
 * ファイルの最終更新時刻（ミリ秒）を取得する
 * ブラウザテスト時は window.__mockGetFileMtime が定義されていればそちらを優先
 * @param {string} filePath
 * @returns {Promise<number|null|undefined>} ミリ秒 / null(ファイルなし) / undefined(取得不可)
 */
async function fetchFileMtime(filePath) {
    if (!filePath) return undefined;

    if (typeof window !== 'undefined' && typeof window.__mockGetFileMtime === 'function') {
        return await window.__mockGetFileMtime(filePath);
    }

    if (window.__TAURI__ && typeof invoke === 'function') {
        try {
            const mtime = await invoke('get_file_mtime', { path: filePath });
            return mtime === null || typeof mtime === 'number' ? mtime : undefined;
        } catch (err) {
            console.warn('[ExternalWatcher] get_file_mtime failed:', filePath, err);
            return undefined;
        }
    }

    return undefined;
}

/**
 * タブの基準 mtime を記録し、外部変更通知状態をクリアする
 * ファイルを開いた直後・保存した直後・再読み込みした直後に呼ぶ
 * @param {Object} tab
 */
async function recordTabFileMtime(tab) {
    if (!tab || !tab.filePath) return;
    const mtime = await fetchFileMtime(tab.filePath);
    if (typeof mtime === 'number') {
        tab.lastKnownMtime = mtime;
    } else if (mtime === null) {
        tab.lastKnownMtime = null;
    }
    tab.externalChangeState = null;
    tab.externalChangeMtime = null;
    tab.dismissedExternalMtime = null;
    updateExternalChangeBanner();
}

/**
 * 通知バナーの表示を現在のアクティブタブ状態に同期する
 */
function updateExternalChangeBanner() {
    const banner = document.getElementById('externalChangeBanner');
    if (!banner) return;

    const tab = typeof getActiveTab === 'function' ? getActiveTab() : null;
    if (!tab || !tab.filePath || !tab.externalChangeState) {
        banner.style.display = 'none';
        banner.removeAttribute('data-change-type');
        return;
    }

    const msgEl = document.getElementById('externalChangeMessage');
    const reloadBtn = document.getElementById('externalChangeReloadBtn');
    const dismissBtn = document.getElementById('externalChangeDismissBtn');

    banner.setAttribute('data-change-type', tab.externalChangeState);

    if (tab.externalChangeState === 'deleted') {
        if (msgEl) {
            msgEl.textContent = `「${tab.title}」は外部で削除または移動されました。保存すると再作成できます。`;
        }
        if (reloadBtn) reloadBtn.style.display = 'none';
        if (dismissBtn) dismissBtn.textContent = '閉じる';
    } else {
        const isDirty = !!tab.isModified;
        if (msgEl) {
            msgEl.textContent = isDirty
                ? `「${tab.title}」は外部で変更されました（再読み込みすると未保存の編集は破棄されます）。`
                : `「${tab.title}」は外部で変更されました。最新の内容を再読み込みしますか？`;
        }
        if (reloadBtn) {
            reloadBtn.style.display = '';
            reloadBtn.textContent = isDirty ? '変更を破棄して再読み込み' : '再読み込み';
        }
        if (dismissBtn) dismissBtn.textContent = '無視';
    }

    banner.style.display = 'flex';
}

/**
 * アクティブタブの外部変更をチェックする
 * @returns {Promise<'unchanged'|'modified'|'deleted'|'skipped'>}
 */
async function checkActiveTabExternalChange() {
    if (externalChangeChecking) return 'skipped';
    const tab = typeof getActiveTab === 'function' ? getActiveTab() : null;
    if (!tab || !tab.filePath) {
        updateExternalChangeBanner();
        return 'skipped';
    }

    externalChangeChecking = true;
    try {
        const currentMtime = await fetchFileMtime(tab.filePath);
        if (typeof currentMtime === 'undefined') {
            return 'skipped';
        }

        // 基準値がまだ未取得なら初回記録のみ行う
        if (typeof tab.lastKnownMtime === 'undefined') {
            tab.lastKnownMtime = currentMtime;
            return 'unchanged';
        }

        // ファイルが削除された場合
        if (currentMtime === null) {
            if (tab.dismissedExternalMtime === 'deleted') {
                return 'deleted';
            }
            tab.externalChangeState = 'deleted';
            tab.externalChangeMtime = null;
            updateExternalChangeBanner();
            return 'deleted';
        }

        // mtime が変化した場合
        if (tab.lastKnownMtime !== null && currentMtime !== tab.lastKnownMtime) {
            if (tab.dismissedExternalMtime === currentMtime) {
                return 'modified';
            }
            tab.externalChangeState = 'modified';
            tab.externalChangeMtime = currentMtime;
            updateExternalChangeBanner();
            return 'modified';
        }

        // 以前通知が出ていたが元に戻った場合
        if (tab.externalChangeState) {
            tab.externalChangeState = null;
            tab.externalChangeMtime = null;
            updateExternalChangeBanner();
        }
        return 'unchanged';
    } finally {
        externalChangeChecking = false;
    }
}

/**
 * アクティブタブをディスクから再読み込みする
 */
async function reloadActiveTabFromDisk() {
    const tab = typeof getActiveTab === 'function' ? getActiveTab() : null;
    if (!tab || !tab.filePath) return false;

    try {
        let contents;
        if (typeof readAndPrepareMarkdownFile === 'function') {
            contents = await readAndPrepareMarkdownFile(tab.filePath);
        } else {
            contents = await readTextFile(tab.filePath);
        }

        const prevScrollTop = editor && editor.parentElement ? editor.parentElement.scrollTop : 0;

        setMarkdown(contents);
        tab.content = editor.innerHTML;
        tab.isModified = false;

        // Undo 履歴を再読み込み後の内容で初期化
        if (typeof undoStack !== 'undefined') undoStack = [];
        if (typeof redoStack !== 'undefined') redoStack = [];
        if (typeof currentState !== 'undefined') currentState = null;
        if (typeof saveEditorState === 'function') saveEditorState();

        if (editor && editor.parentElement) {
            editor.parentElement.scrollTop = prevScrollTop;
        }

        if (typeof renderTabs === 'function') renderTabs();
        if (typeof updateStatusBar === 'function') updateStatusBar();

        await recordTabFileMtime(tab);

        if (typeof showWarn === 'function') {
            showWarn('ファイルを再読み込みしました');
        }
        return true;
    } catch (err) {
        console.error('[ExternalWatcher] 再読み込みに失敗:', err);
        if (typeof showError === 'function') {
            showError('ファイルの再読み込みに失敗しました: ' + (err.message || String(err)));
        }
        return false;
    }
}

/**
 * 現在の外部変更通知を無視する（さらに別時刻へ更新されたら再通知）
 */
function dismissActiveTabExternalChange() {
    const tab = typeof getActiveTab === 'function' ? getActiveTab() : null;
    if (!tab) return;

    if (tab.externalChangeState === 'deleted') {
        tab.dismissedExternalMtime = 'deleted';
    } else if (typeof tab.externalChangeMtime === 'number') {
        tab.dismissedExternalMtime = tab.externalChangeMtime;
    }
    tab.externalChangeState = null;
    updateExternalChangeBanner();
}

/**
 * タブ切替時に呼ばれるフック
 */
function onTabSwitchedForExternalWatcher() {
    updateExternalChangeBanner();
    checkActiveTabExternalChange();
}

/**
 * 外部変更監視の初期化
 */
function initExternalChangeWatcher() {
    const reloadBtn = document.getElementById('externalChangeReloadBtn');
    const dismissBtn = document.getElementById('externalChangeDismissBtn');

    if (reloadBtn && !reloadBtn.__externalWatcherBound) {
        reloadBtn.addEventListener('click', () => {
            reloadActiveTabFromDisk();
        });
        reloadBtn.__externalWatcherBound = true;
    }

    if (dismissBtn && !dismissBtn.__externalWatcherBound) {
        dismissBtn.addEventListener('click', () => {
            dismissActiveTabExternalChange();
        });
        dismissBtn.__externalWatcherBound = true;
    }

    window.addEventListener('focus', () => {
        checkActiveTabExternalChange();
    });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            checkActiveTabExternalChange();
        }
    });

    if (externalChangePollTimer) {
        clearInterval(externalChangePollTimer);
    }
    externalChangePollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
            checkActiveTabExternalChange();
        }
    }, EXTERNAL_CHANGE_POLL_INTERVAL_MS);
}

// グローバル公開（テスト・他モジュール連携用）
if (typeof window !== 'undefined') {
    window.recordTabFileMtime = recordTabFileMtime;
    window.checkActiveTabExternalChange = checkActiveTabExternalChange;
    window.reloadActiveTabFromDisk = reloadActiveTabFromDisk;
    window.dismissActiveTabExternalChange = dismissActiveTabExternalChange;
    window.updateExternalChangeBanner = updateExternalChangeBanner;
}
