/**
 * SuMark WYSIWYG ↔ Markdown ソース切替モジュール (sourceMode.js)
 *
 * ショートカット（Cmd/Ctrl+/）やツールバー・ステータスバーのボタンで
 * WYSIWYG 編集と生 Markdown ソース編集を即座に切り替える。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const SOURCE_MODE_WYSIWYG_ONLY_BTN_IDS = [
    'boldBtn', 'italicBtn', 'strikeBtn', 'codeBtn',
    'highlightBtn', 'supBtn', 'subBtn',
    'linkBtn', 'imageBtn', 'mermaidBtn',
    'h1Btn', 'h2Btn', 'h3Btn',
    'ulBtn', 'olBtn', 'taskBtn',
    'tableBtn', 'codeBlockBtn', 'quoteBtn', 'calloutBtn',
    'toggleBtn', 'hrBtn', 'frontmatterBtn',
    'dateBtn', 'timeBtn', 'datetimeBtn',
    'tocBtn', 'emojiBtn',
    'undoBtn', 'redoBtn', 'searchBtn', 'replaceBtn',
];

let sourceModeActive = false;
let sourceModeDirtySinceEnter = false;

/**
 * 現在ソースモードかどうかを返す
 */
function isSourceModeActive() {
    return sourceModeActive;
}

/**
 * ソースエディタのテキストを取得
 */
function getSourceEditorValue() {
    const ta = document.getElementById('sourceEditor');
    return ta ? ta.value : '';
}

/**
 * ソースモード中の文字数・行数をステータスバーへ反映
 */
function updateWordCountFromSource() {
    const ta = document.getElementById('sourceEditor');
    const span = document.getElementById('wordCount');
    if (!ta || !span) return;
    const text = ta.value || '';
    const chars = text.replace(/\r?\n/g, '').length;
    const lines = text.length === 0 ? 0 : text.split('\n').length;
    span.textContent = `${chars} 文字 | ${lines} 行`;
}

/**
 * ツールバーボタンとステータスバー表示をモードに合わせて更新
 */
function updateSourceModeUI() {
    const btn = document.getElementById('sourceModeBtn');
    const badge = document.getElementById('editorModeBadge');

    if (btn) {
        btn.classList.toggle('active', sourceModeActive);
        btn.title = sourceModeActive
            ? 'WYSIWYG モードへ戻す (Cmd/Ctrl+/)'
            : 'Markdown ソースモードへ切替 (Cmd/Ctrl+/)';
    }
    if (badge) {
        badge.textContent = sourceModeActive ? 'ソース' : 'WYSIWYG';
        badge.classList.toggle('source-active', sourceModeActive);
    }

    SOURCE_MODE_WYSIWYG_ONLY_BTN_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.disabled = sourceModeActive;
        }
    });
}

/**
 * ソースモード中の編集内容を WYSIWYG DOM へ同期する（タブ切替前など）
 */
function syncSourceModeToWysiwygIfNeeded() {
    if (!sourceModeActive || !sourceModeDirtySinceEnter) return;
    const ta = document.getElementById('sourceEditor');
    if (!ta) return;

    const md = ta.value;
    sourceModeActive = false;
    try {
        if (typeof setMarkdown === 'function') {
            setMarkdown(md);
        }
        const tab = typeof getActiveTab === 'function' ? getActiveTab() : null;
        if (tab && typeof editor !== 'undefined' && editor) {
            tab.content = editor.innerHTML;
            tab.lastMarkdownSnapshot = md;
        }
    } finally {
        sourceModeActive = true;
        sourceModeDirtySinceEnter = false;
    }
}

/**
 * ソースモード表示中に外部から setMarkdown() が呼ばれた場合（ファイルを開く・再読み込み等）、
 * ソースエディタ（#sourceEditor）の内容を同期する。
 * @param {string} md
 */
function syncSourceEditorFromMarkdown(md) {
    if (!sourceModeActive) return;
    const ta = document.getElementById('sourceEditor');
    if (!ta) return;

    ta.value = typeof md === 'string' ? md : '';
    sourceModeDirtySinceEnter = false;
    updateWordCountFromSource();
}

/**
 * タブ切替後にソースモードの表示内容を新しいアクティブタブへ同期
 */
function syncWysiwygToSourceModeAfterTabSwitch() {
    if (!sourceModeActive) return;
    const ta = document.getElementById('sourceEditor');
    if (!ta) return;

    // 一時的にソースモードフラグを落として DOM から Markdown を生成
    sourceModeActive = false;
    let md = '';
    try {
        if (typeof getMarkdown === 'function') {
            md = getMarkdown();
        }
    } finally {
        sourceModeActive = true;
    }

    ta.value = md;
    sourceModeDirtySinceEnter = false;
    updateWordCountFromSource();
}

/**
 * ソースモードの ON / OFF を設定
 * @param {boolean} enable
 */
function setSourceMode(enable) {
    const nextState = !!enable;
    if (nextState === sourceModeActive) return;

    const ta = document.getElementById('sourceEditor');
    const editorEl = typeof editor !== 'undefined' && editor ? editor : document.getElementById('editor');
    if (!ta || !editorEl) return;

    if (typeof hideSlashCommandMenu === 'function') {
        hideSlashCommandMenu();
    }

    if (nextState) {
        // WYSIWYG → ソース
        const md = typeof getMarkdown === 'function' ? getMarkdown() : '';
        ta.value = md;
        sourceModeDirtySinceEnter = false;
        sourceModeActive = true;

        editorEl.style.display = 'none';
        ta.style.display = 'block';
        updateSourceModeUI();
        updateWordCountFromSource();
        ta.focus();
    } else {
        // ソース → WYSIWYG
        const md = ta.value;
        const wasDirty = sourceModeDirtySinceEnter;
        sourceModeActive = false;
        sourceModeDirtySinceEnter = false;

        ta.style.display = 'none';
        editorEl.style.display = '';
        updateSourceModeUI();

        if (wasDirty && typeof setMarkdown === 'function') {
            setMarkdown(md);
            const tab = typeof getActiveTab === 'function' ? getActiveTab() : null;
            if (tab) {
                tab.content = editorEl.innerHTML;
                tab.lastMarkdownSnapshot = md;
            }
            if (typeof saveEditorState === 'function') saveEditorState();
        }

        if (typeof updateWordCount === 'function') updateWordCount();
        if (typeof scheduleOutlineRefresh === 'function') scheduleOutlineRefresh(50);
        editorEl.focus();
    }
}

/**
 * WYSIWYG ↔ ソースモードをトグル
 */
function toggleSourceMode() {
    setSourceMode(!sourceModeActive);
}

/**
 * ソースモードの初期化
 */
function initSourceMode() {
    const ta = document.getElementById('sourceEditor');
    const badge = document.getElementById('editorModeBadge');

    if (ta && !ta.__sourceModeBound) {
        ta.addEventListener('input', () => {
            sourceModeDirtySinceEnter = true;
            updateWordCountFromSource();
            if (typeof markModified === 'function') {
                markModified();
            }
        });

        ta.addEventListener('keydown', (e) => {
            // Tab キーで2スペース挿入
            if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
                e.preventDefault();
                const start = ta.selectionStart;
                const end = ta.selectionEnd;
                ta.value = ta.value.slice(0, start) + '  ' + ta.value.slice(end);
                ta.selectionStart = ta.selectionEnd = start + 2;
                ta.dispatchEvent(new Event('input', { bubbles: true }));
                return;
            }

            const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
            const mod = isMac ? e.metaKey : e.ctrlKey;
            if (!mod) return;

            const key = e.key.toLowerCase();
            if (key === 's') {
                e.preventDefault();
                if (e.shiftKey) {
                    if (typeof saveAsFile === 'function') saveAsFile();
                } else {
                    if (typeof saveFile === 'function') saveFile();
                }
            } else if (key === 'o' && !e.shiftKey) {
                e.preventDefault();
                if (typeof openFile === 'function') openFile();
            } else if (key === 'n') {
                e.preventDefault();
                if (typeof newFile === 'function') newFile();
            } else if (key === 'w') {
                e.preventDefault();
                if (typeof closeTab === 'function' && typeof activeTabId !== 'undefined' && activeTabId !== null) {
                    closeTab(activeTabId);
                }
            }
        });

        ta.__sourceModeBound = true;
    }

    if (badge && !badge.__sourceModeBound) {
        badge.addEventListener('click', () => toggleSourceMode());
        badge.__sourceModeBound = true;
    }

    // グローバルショートカット: Cmd/Ctrl+/ でソースモード切替
    document.addEventListener('keydown', (e) => {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const mod = isMac ? e.metaKey : e.ctrlKey;
        if (mod && !e.shiftKey && !e.altKey && (e.key === '/' || e.code === 'Slash')) {
            e.preventDefault();
            e.stopPropagation();
            toggleSourceMode();
        }
    }, true);

    updateSourceModeUI();
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.initSourceMode = initSourceMode;
    window.toggleSourceMode = toggleSourceMode;
    window.setSourceMode = setSourceMode;
    window.isSourceModeActive = isSourceModeActive;
    window.syncSourceModeToWysiwygIfNeeded = syncSourceModeToWysiwygIfNeeded;
    window.syncWysiwygToSourceModeAfterTabSwitch = syncWysiwygToSourceModeAfterTabSwitch;
    window.syncSourceEditorFromMarkdown = syncSourceEditorFromMarkdown;
}
