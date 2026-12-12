/**
 * SuMark 最近開いたファイル履歴 & クイックオープンモジュール (recentFiles.js)
 *
 * 過去に開いた/保存したファイルの履歴管理と、
 * クイックオープンダイアログ（Cmd/Ctrl+Shift+O）を担当する。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const RECENT_FILES_STORAGE_KEY = 'sumark_recent_files_v1';
const RECENT_FILES_DATA_PATH = 'recent-files.json';
const RECENT_FILES_MAX = 30;

let recentFilesList = [];
let recentFilesLoaded = false;
let quickOpenSelectedIndex = 0;
let quickOpenFilteredItems = [];
let quickOpenReturnFocusEl = null;

/**
 * 履歴パスを正規化
 */
function normalizeRecentFilePath(rawPath) {
    if (!rawPath || typeof rawPath !== 'string') return '';
    if (typeof normalizeFilePath === 'function') {
        return normalizeFilePath(rawPath);
    }
    return rawPath.trim().replace(/\\/g, '/');
}

/**
 * ファイルパスから表示用ファイル名を抽出
 */
function extractRecentFileTitle(filePath) {
    const normalized = normalizeRecentFilePath(filePath);
    const parts = normalized.split('/');
    return parts[parts.length - 1] || normalized || '無題';
}

/**
 * ファイルパスから親ディレクトリ文字列を抽出
 */
function extractRecentFileDir(filePath) {
    const normalized = normalizeRecentFilePath(filePath);
    const lastSlash = normalized.lastIndexOf('/');
    if (lastSlash <= 0) return '';
    return normalized.substring(0, lastSlash);
}

/**
 * 履歴配列を正規化・重複排除・件数制限
 */
function sanitizeRecentFilesList(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const result = [];
    for (const item of items) {
        if (!item || typeof item.path !== 'string') continue;
        const normalizedPath = normalizeRecentFilePath(item.path);
        if (!normalizedPath || seen.has(normalizedPath)) continue;
        seen.add(normalizedPath);
        result.push({
            path: normalizedPath,
            title: (typeof item.title === 'string' && item.title.trim())
                ? item.title.trim()
                : extractRecentFileTitle(normalizedPath),
            lastOpenedAt: typeof item.lastOpenedAt === 'number' ? item.lastOpenedAt : Date.now(),
        });
        if (result.length >= RECENT_FILES_MAX) break;
    }
    return result;
}

/**
 * 永続ストレージから履歴を読み込む
 */
async function loadRecentFiles() {
    try {
        let raw = null;
        if (window.__TAURI__ && typeof invoke === 'function') {
            raw = await invoke('read_app_data_file', { relPath: RECENT_FILES_DATA_PATH });
        } else if (typeof localStorage !== 'undefined') {
            raw = localStorage.getItem(RECENT_FILES_STORAGE_KEY);
        }

        if (raw) {
            const parsed = JSON.parse(raw);
            recentFilesList = sanitizeRecentFilesList(parsed);
        } else {
            recentFilesList = [];
        }
    } catch (err) {
        console.warn('[RecentFiles] 履歴の読み込みに失敗:', err);
        recentFilesList = [];
    }
    recentFilesLoaded = true;
    return recentFilesList;
}

/**
 * 履歴を永続ストレージへ保存する
 */
async function saveRecentFiles() {
    const json = JSON.stringify(recentFilesList, null, 2);
    try {
        if (window.__TAURI__ && typeof invoke === 'function') {
            await invoke('write_app_data_file', {
                relPath: RECENT_FILES_DATA_PATH,
                content: json,
            });
        } else if (typeof localStorage !== 'undefined') {
            localStorage.setItem(RECENT_FILES_STORAGE_KEY, json);
        }
    } catch (err) {
        console.warn('[RecentFiles] 履歴の保存に失敗:', err);
    }
}

/**
 * 最近開いたファイル履歴を取得（シャローコピー）
 */
function getRecentFiles() {
    return recentFilesList.map(item => ({ ...item }));
}

/**
 * 履歴にファイルを追加（重複は先頭へ移動）
 */
async function addRecentFile(filePath) {
    const normalizedPath = normalizeRecentFilePath(filePath);
    if (!normalizedPath) return;

    if (!recentFilesLoaded) {
        await loadRecentFiles();
    }

    const title = extractRecentFileTitle(normalizedPath);
    const filtered = recentFilesList.filter(item => item.path !== normalizedPath);
    filtered.unshift({
        path: normalizedPath,
        title,
        lastOpenedAt: Date.now(),
    });
    recentFilesList = filtered.slice(0, RECENT_FILES_MAX);
    await saveRecentFiles();
}

/**
 * 指定パスの履歴を削除
 */
async function removeRecentFile(filePath) {
    const normalizedPath = normalizeRecentFilePath(filePath);
    if (!normalizedPath) return;

    recentFilesList = recentFilesList.filter(item => item.path !== normalizedPath);
    await saveRecentFiles();
}

/**
 * 全履歴をクリア
 */
async function clearRecentFiles() {
    recentFilesList = [];
    await saveRecentFiles();
}

/**
 * 検索クエリで履歴を絞り込む（スペース区切り AND 検索・大小無視）
 */
function filterRecentFiles(query) {
    const trimmed = String(query || '').trim().toLowerCase();
    if (!trimmed) {
        return recentFilesList.slice();
    }
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    return recentFilesList.filter(item => {
        const haystack = (item.title + ' ' + item.path).toLowerCase();
        return tokens.every(token => haystack.includes(token));
    });
}

/**
 * 指定パスのファイルが現在タブで開かれているか判定
 */
function isRecentFileOpenInTab(filePath) {
    if (typeof tabs === 'undefined' || !Array.isArray(tabs)) return false;
    return tabs.some(t => t && t.filePath === filePath);
}

/**
 * 相対時刻の簡易表示
 */
function formatRecentTimestamp(ts) {
    if (!ts || typeof ts !== 'number') return '';
    const diffMs = Date.now() - ts;
    if (diffMs < 60 * 1000) return 'たった今';
    const diffMin = Math.floor(diffMs / (60 * 1000));
    if (diffMin < 60) return diffMin + '分前';
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return diffHour + '時間前';
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay < 7) return diffDay + '日前';
    const d = new Date(ts);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd}`;
}

/**
 * クイックオープンダイアログのDOMを確保（遅延生成）
 */
function ensureQuickOpenDialog() {
    let overlay = document.getElementById('quickOpenOverlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'quickOpenOverlay';
    overlay.className = 'quick-open-overlay';
    overlay.style.display = 'none';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '最近開いたファイル / クイックオープン');

    overlay.innerHTML = `
        <div class="quick-open-dialog" id="quickOpenDialog">
            <div class="quick-open-header">
                <input type="text" id="quickOpenInput" class="quick-open-input" placeholder="最近開いたファイルを検索（ファイル名・パス）..." autocomplete="off" spellcheck="false" />
                <button type="button" id="quickOpenCloseBtn" class="quick-open-close-btn" title="閉じる (Esc)">×</button>
            </div>
            <div class="quick-open-list" id="quickOpenList" role="listbox"></div>
            <div class="quick-open-footer">
                <span class="quick-open-hint">↑↓ 選択 ・ Enter 開く ・ Esc 閉じる</span>
                <button type="button" id="quickOpenClearBtn" class="quick-open-clear-btn">履歴をクリア</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector('#quickOpenInput');
    const closeBtn = overlay.querySelector('#quickOpenCloseBtn');
    const clearBtn = overlay.querySelector('#quickOpenClearBtn');

    // 背景クリックで閉じる
    overlay.addEventListener('mousedown', (e) => {
        if (e.target === overlay) {
            hideQuickOpenDialog();
        }
    });

    closeBtn.addEventListener('click', () => {
        hideQuickOpenDialog();
    });

    clearBtn.addEventListener('click', async () => {
        await clearRecentFiles();
        renderQuickOpenList(input.value);
        input.focus();
    });

    input.addEventListener('input', () => {
        quickOpenSelectedIndex = 0;
        renderQuickOpenList(input.value);
    });

    input.addEventListener('keydown', async (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            hideQuickOpenDialog();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (quickOpenFilteredItems.length > 0) {
                quickOpenSelectedIndex = (quickOpenSelectedIndex + 1) % quickOpenFilteredItems.length;
                updateQuickOpenSelection();
            }
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (quickOpenFilteredItems.length > 0) {
                quickOpenSelectedIndex = (quickOpenSelectedIndex - 1 + quickOpenFilteredItems.length) % quickOpenFilteredItems.length;
                updateQuickOpenSelection();
            }
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            const target = quickOpenFilteredItems[quickOpenSelectedIndex];
            if (target) {
                await openRecentFileItem(target.path);
            }
        }
    });

    return overlay;
}

/**
 * 選択行のハイライト表示とスクロール追従を更新
 */
function updateQuickOpenSelection() {
    const listEl = document.getElementById('quickOpenList');
    if (!listEl) return;
    const rows = listEl.querySelectorAll('.quick-open-item');
    rows.forEach((row, idx) => {
        const isSelected = idx === quickOpenSelectedIndex;
        row.classList.toggle('selected', isSelected);
        row.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        if (isSelected && typeof row.scrollIntoView === 'function') {
            row.scrollIntoView({ block: 'nearest' });
        }
    });
}

/**
 * クイックオープンの候補リストを描画
 */
function renderQuickOpenList(query) {
    const listEl = document.getElementById('quickOpenList');
    const clearBtn = document.getElementById('quickOpenClearBtn');
    if (!listEl) return;

    quickOpenFilteredItems = filterRecentFiles(query);
    if (quickOpenSelectedIndex >= quickOpenFilteredItems.length) {
        quickOpenSelectedIndex = Math.max(0, quickOpenFilteredItems.length - 1);
    }

    if (clearBtn) {
        clearBtn.disabled = recentFilesList.length === 0;
    }

    listEl.innerHTML = '';

    if (quickOpenFilteredItems.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'quick-open-empty';
        empty.textContent = recentFilesList.length === 0
            ? '最近開いたファイルはありません'
            : '一致するファイルが見つかりません';
        listEl.appendChild(empty);
        return;
    }

    quickOpenFilteredItems.forEach((item, idx) => {
        const row = document.createElement('div');
        row.className = 'quick-open-item' + (idx === quickOpenSelectedIndex ? ' selected' : '');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', idx === quickOpenSelectedIndex ? 'true' : 'false');
        row.setAttribute('data-path', item.path);

        const main = document.createElement('div');
        main.className = 'quick-open-item-main';

        const titleRow = document.createElement('div');
        titleRow.className = 'quick-open-item-title-row';

        const titleSpan = document.createElement('span');
        titleSpan.className = 'quick-open-item-title';
        titleSpan.textContent = item.title;
        titleRow.appendChild(titleSpan);

        if (isRecentFileOpenInTab(item.path)) {
            const badge = document.createElement('span');
            badge.className = 'quick-open-item-badge';
            badge.textContent = '開いています';
            titleRow.appendChild(badge);
        }

        const dirSpan = document.createElement('div');
        dirSpan.className = 'quick-open-item-path';
        dirSpan.textContent = extractRecentFileDir(item.path) || item.path;
        dirSpan.title = item.path;

        main.appendChild(titleRow);
        main.appendChild(dirSpan);

        const meta = document.createElement('div');
        meta.className = 'quick-open-item-meta';

        const timeSpan = document.createElement('span');
        timeSpan.className = 'quick-open-item-time';
        timeSpan.textContent = formatRecentTimestamp(item.lastOpenedAt);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'quick-open-item-remove';
        removeBtn.title = '履歴から削除';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            await removeRecentFile(item.path);
            const input = document.getElementById('quickOpenInput');
            renderQuickOpenList(input ? input.value : '');
            if (input) input.focus();
        });

        meta.appendChild(timeSpan);
        meta.appendChild(removeBtn);

        row.appendChild(main);
        row.appendChild(meta);

        row.addEventListener('mouseenter', () => {
            quickOpenSelectedIndex = idx;
            updateQuickOpenSelection();
        });

        row.addEventListener('click', async () => {
            await openRecentFileItem(item.path);
        });

        listEl.appendChild(row);
    });
}

/**
 * 履歴からファイルを開く（存在しない場合は警告して履歴から除外）
 */
async function openRecentFileItem(filePath) {
    hideQuickOpenDialog();
    try {
        // 既に開いているタブがあればそのまま切り替え
        if (typeof tabs !== 'undefined' && Array.isArray(tabs)) {
            const existing = tabs.find(t => t && t.filePath === filePath);
            if (existing && typeof switchTab === 'function') {
                switchTab(existing.id);
                await addRecentFile(filePath);
                return;
            }
        }

        // Tauri 環境では存在チェックを行い、消えていれば履歴から除去
        if (window.__TAURI__ && typeof exists === 'function') {
            const fileExists = await exists(filePath);
            if (!fileExists) {
                await removeRecentFile(filePath);
                if (typeof showWarn === 'function') {
                    showWarn('ファイルが見つからないため履歴から削除しました: ' + extractRecentFileTitle(filePath));
                }
                return;
            }
        }

        if (typeof openFileFromPath === 'function') {
            await openFileFromPath(filePath);
        }
    } catch (err) {
        console.error('[RecentFiles] ファイルを開けませんでした:', err);
        if (typeof showError === 'function') {
            showError('ファイルを開けませんでした: ' + (err.message || String(err)));
        }
    }
}

/**
 * クイックオープンダイアログを開く
 */
async function showQuickOpenDialog() {
    if (!recentFilesLoaded) {
        await loadRecentFiles();
    }

    quickOpenReturnFocusEl = document.activeElement;
    const overlay = ensureQuickOpenDialog();
    const input = overlay.querySelector('#quickOpenInput');

    quickOpenSelectedIndex = 0;
    input.value = '';
    renderQuickOpenList('');

    overlay.style.display = 'flex';
    requestAnimationFrame(() => {
        input.focus();
        input.select();
    });
}

/**
 * クイックオープンダイアログを閉じる
 */
function hideQuickOpenDialog() {
    const overlay = document.getElementById('quickOpenOverlay');
    if (!overlay || overlay.style.display === 'none') return;
    overlay.style.display = 'none';

    if (typeof editor !== 'undefined' && editor) {
        editor.focus();
    } else if (quickOpenReturnFocusEl && typeof quickOpenReturnFocusEl.focus === 'function') {
        quickOpenReturnFocusEl.focus();
    }
    quickOpenReturnFocusEl = null;
}

/**
 * クイックオープンダイアログが開いているか判定
 */
function isQuickOpenVisible() {
    const overlay = document.getElementById('quickOpenOverlay');
    return !!(overlay && overlay.style.display !== 'none');
}

/**
 * 最近開いたファイル機能の初期化
 */
function initRecentFiles() {
    loadRecentFiles();

    // エディタ外にフォーカスがある場合でも Cmd/Ctrl+Shift+O で開けるようにする
    document.addEventListener('keydown', (e) => {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const mod = isMac ? e.metaKey : e.ctrlKey;
        if (mod && e.shiftKey && e.key.toLowerCase() === 'o') {
            e.preventDefault();
            e.stopPropagation();
            if (isQuickOpenVisible()) {
                hideQuickOpenDialog();
            } else {
                showQuickOpenDialog();
            }
        }
    }, true);
}

// テスト・外部参照用グローバル公開
if (typeof window !== 'undefined') {
    window.loadRecentFiles = loadRecentFiles;
    window.getRecentFiles = getRecentFiles;
    window.addRecentFile = addRecentFile;
    window.removeRecentFile = removeRecentFile;
    window.clearRecentFiles = clearRecentFiles;
    window.showQuickOpenDialog = showQuickOpenDialog;
    window.hideQuickOpenDialog = hideQuickOpenDialog;
}
