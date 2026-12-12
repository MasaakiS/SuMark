/**
 * SuMark アウトライン（見出しナビゲーション）サイドバーモジュール (outlineSidebar.js)
 *
 * エディタ内の見出し（H1〜H6）を一覧表示し、クリックジャンプと
 * スクロール追従による現在位置ハイライトを提供する。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const OUTLINE_OPEN_STORAGE_KEY = 'sumark_outline_open_v1';

let outlineVisible = false;
let outlineUpdateTimer = null;
let outlineScrollRaf = null;
let outlineHeadingNodes = [];

/**
 * エディタ内の見出し要素を収集する
 */
function collectOutlineHeadings() {
    if (typeof editor === 'undefined' || !editor) return [];
    const headings = Array.from(editor.querySelectorAll('h1, h2, h3, h4, h5, h6'));
    return headings
        .map((el, idx) => ({
            el,
            level: parseInt(el.tagName.substring(1), 10) || 1,
            text: (el.textContent || '').replace(/\u200B/g, '').trim(),
            index: idx,
        }))
        .filter(item => item.text.length > 0);
}

/**
 * アウトラインリストを再描画する
 */
function refreshOutlineSidebar() {
    if (!outlineVisible) return;
    const listEl = document.getElementById('outlineList');
    if (!listEl) return;

    const headings = collectOutlineHeadings();
    outlineHeadingNodes = headings;
    listEl.innerHTML = '';

    if (headings.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'outline-empty';
        empty.textContent = '見出しがありません';
        listEl.appendChild(empty);
        return;
    }

    const minLevel = Math.min(...headings.map(h => h.level));

    headings.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'outline-item outline-level-' + item.level;
        btn.setAttribute('data-outline-index', String(idx));
        btn.style.paddingLeft = (12 + Math.max(0, item.level - minLevel) * 14) + 'px';
        btn.title = item.text;
        btn.textContent = item.text;

        btn.addEventListener('click', () => {
            if (typeof isSourceModeActive === 'function' && isSourceModeActive()) {
                if (typeof setSourceMode === 'function') {
                    setSourceMode(false);
                }
            }
            if (item.el && typeof item.el.scrollIntoView === 'function') {
                item.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            setActiveOutlineIndex(idx);
        });

        listEl.appendChild(btn);
    });

    updateActiveOutlineByScroll();
}

/**
 * デバウンス付きでアウトライン更新を予約
 */
function scheduleOutlineRefresh(delayMs = 150) {
    if (!outlineVisible) return;
    if (outlineUpdateTimer) {
        clearTimeout(outlineUpdateTimer);
    }
    outlineUpdateTimer = setTimeout(() => {
        outlineUpdateTimer = null;
        refreshOutlineSidebar();
    }, delayMs);
}

/**
 * アクティブ見出し項目をハイライト
 */
function setActiveOutlineIndex(activeIdx) {
    const listEl = document.getElementById('outlineList');
    if (!listEl) return;
    const items = listEl.querySelectorAll('.outline-item');
    items.forEach((btn, idx) => {
        btn.classList.toggle('active', idx === activeIdx);
    });
}

/**
 * スクロール位置から現在表示中の見出しを判定してハイライト
 */
function updateActiveOutlineByScroll() {
    if (!outlineVisible || outlineHeadingNodes.length === 0) return;
    const container = document.querySelector('.editor-container');
    if (!container) return;

    const containerTop = container.getBoundingClientRect().top;
    let activeIdx = 0;

    for (let i = 0; i < outlineHeadingNodes.length; i++) {
        const rect = outlineHeadingNodes[i].el.getBoundingClientRect();
        if (rect.top - containerTop <= 80) {
            activeIdx = i;
        } else {
            break;
        }
    }

    setActiveOutlineIndex(activeIdx);
}

/**
 * アウトラインサイドバーの表示状態を設定
 */
function setOutlineVisible(visible, persist = true) {
    outlineVisible = !!visible;
    const sidebar = document.getElementById('outlineSidebar');
    const toggleBtn = document.getElementById('outlineBtn');

    if (sidebar) {
        sidebar.style.display = outlineVisible ? 'flex' : 'none';
    }
    if (toggleBtn) {
        toggleBtn.classList.toggle('active', outlineVisible);
    }

    if (persist && typeof localStorage !== 'undefined') {
        try {
            localStorage.setItem(OUTLINE_OPEN_STORAGE_KEY, outlineVisible ? '1' : '0');
        } catch (_) { /* ignore */ }
    }

    if (outlineVisible) {
        refreshOutlineSidebar();
    }
}

/**
 * アウトラインサイドバーの開閉をトグル
 */
function toggleOutlineSidebar() {
    setOutlineVisible(!outlineVisible, true);
}

/**
 * アウトラインサイドバーの初期化
 */
function initOutlineSidebar() {
    const closeBtn = document.getElementById('outlineCloseBtn');
    if (closeBtn && !closeBtn.__outlineBound) {
        closeBtn.addEventListener('click', () => setOutlineVisible(false, true));
        closeBtn.__outlineBound = true;
    }

    const container = document.querySelector('.editor-container');
    if (container && !container.__outlineScrollBound) {
        container.addEventListener('scroll', () => {
            if (!outlineVisible) return;
            if (outlineScrollRaf) cancelAnimationFrame(outlineScrollRaf);
            outlineScrollRaf = requestAnimationFrame(() => {
                outlineScrollRaf = null;
                updateActiveOutlineByScroll();
            });
        }, { passive: true });
        container.__outlineScrollBound = true;
    }

    if (typeof editor !== 'undefined' && editor && !editor.__outlineObserver) {
        const observer = new MutationObserver(() => {
            if (outlineVisible) {
                scheduleOutlineRefresh(150);
            }
        });
        observer.observe(editor, {
            childList: true,
            subtree: true,
            characterData: true,
        });
        editor.__outlineObserver = observer;
    }

    // ショートカット: Cmd/Ctrl+Shift+L でアウトライン切替
    document.addEventListener('keydown', (e) => {
        const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const mod = isMac ? e.metaKey : e.ctrlKey;
        if (mod && e.shiftKey && e.key.toLowerCase() === 'l') {
            e.preventDefault();
            e.stopPropagation();
            toggleOutlineSidebar();
        }
    }, true);

    // 前回の開閉状態を復元（デフォルトは閉じ）
    let savedOpen = false;
    try {
        if (typeof localStorage !== 'undefined') {
            savedOpen = localStorage.getItem(OUTLINE_OPEN_STORAGE_KEY) === '1';
        }
    } catch (_) { /* ignore */ }
    setOutlineVisible(savedOpen, false);
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.initOutlineSidebar = initOutlineSidebar;
    window.toggleOutlineSidebar = toggleOutlineSidebar;
    window.setOutlineVisible = setOutlineVisible;
    window.refreshOutlineSidebar = refreshOutlineSidebar;
    window.scheduleOutlineRefresh = scheduleOutlineRefresh;
}
