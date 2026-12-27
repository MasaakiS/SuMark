/**
 * SuMark スラッシュコマンド（/ メニュー）モジュール (slashCommand.js)
 *
 * エディタ内で "/" を入力するとキャレット位置にコマンドパレットを表示し、
 * キーボードだけで見出し・テーブル・コールアウト・トグル・コードブロック・
 * Mermaid・目次・Frontmatter・日時などを素早く挿入できる。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const SLASH_COMMANDS = [
    { id: 'h1',          icon: 'H1', label: '見出し 1',          desc: '大見出しを挿入',            keywords: ['h1', 'heading', 'title', '見出し', 'たいとる'], action: () => typeof applyHeading === 'function' && applyHeading(1) },
    { id: 'h2',          icon: 'H2', label: '見出し 2',          desc: '中見出しを挿入',            keywords: ['h2', 'heading', '見出し'],                    action: () => typeof applyHeading === 'function' && applyHeading(2) },
    { id: 'h3',          icon: 'H3', label: '見出し 3',          desc: '小見出しを挿入',            keywords: ['h3', 'heading', '見出し'],                    action: () => typeof applyHeading === 'function' && applyHeading(3) },
    { id: 'ul',          icon: '•',  label: '箇条書きリスト',     desc: '箇条書きを開始',            keywords: ['ul', 'list', 'bullet', 'リスト', '箇条書き'], action: () => typeof insertUnorderedList === 'function' && insertUnorderedList() },
    { id: 'ol',          icon: '1.', label: '番号付きリスト',     desc: '番号付きリストを開始',      keywords: ['ol', 'list', 'number', '番号'],               action: () => typeof insertOrderedList === 'function' && insertOrderedList() },
    { id: 'task',        icon: '☑',  label: 'タスクリスト',       desc: 'チェックボックス付きリスト', keywords: ['task', 'todo', 'check', 'タスク', 'チェック'], action: () => typeof insertTaskList === 'function' && insertTaskList() },
    { id: 'table',       icon: '⊞',  label: 'テーブル',           desc: '表を挿入',                  keywords: ['table', 'grid', '表', 'テーブル'],            action: () => typeof insertTable === 'function' && insertTable() },
    { id: 'code',        icon: '</>', label: 'コードブロック',    desc: 'シンタックスハイライト付き', keywords: ['code', 'fence', 'pre', 'コード'],             action: () => typeof insertCodeBlock === 'function' && insertCodeBlock() },
    { id: 'quote',       icon: '❝',  label: '引用',               desc: '引用ブロックを挿入',        keywords: ['quote', 'blockquote', '引用'],                action: () => typeof applyBlockquote === 'function' && applyBlockquote() },
    { id: 'callout',     icon: 'ℹ️', label: 'コールアウト',       desc: 'Note / Warning アラート枠', keywords: ['callout', 'alert', 'note', 'warning', 'tip', 'コールアウト', 'アラート'], action: () => typeof insertCallout === 'function' && insertCallout('note') },
    { id: 'toggle',      icon: '▶',  label: 'トグル',             desc: '折りたたみブロックを挿入',  keywords: ['toggle', 'details', 'collapse', 'トグル', '折りたたみ'], action: () => typeof insertToggle === 'function' && insertToggle() },
    { id: 'hr',          icon: '―',  label: '水平線',             desc: '区切り線を挿入',            keywords: ['hr', 'divider', 'line', '水平線', '区切り'],  action: () => typeof insertHorizontalRule === 'function' && insertHorizontalRule() },
    { id: 'mermaid',     icon: '◇',  label: 'Mermaid 図',         desc: 'フローチャート等の図表',    keywords: ['mermaid', 'diagram', 'chart', '図'],          action: () => { const btn = document.getElementById('mermaidBtn'); if (btn) btn.click(); } },
    { id: 'toc',         icon: '📑', label: '目次（TOC）',        desc: '見出しから目次を自動生成',  keywords: ['toc', 'contents', '目次'],                    action: () => typeof insertTOC === 'function' && insertTOC() },
    { id: 'frontmatter', icon: '⚙',  label: 'YAML Frontmatter',   desc: '先頭メタデータブロック',    keywords: ['frontmatter', 'yaml', 'meta', 'メタデータ'],  action: () => typeof insertFrontmatter === 'function' && insertFrontmatter() },
    { id: 'date',        icon: '📅', label: '日付を挿入',         desc: '今日の日付を挿入',          keywords: ['date', 'today', '日付', '今日'],              action: () => typeof insertDate === 'function' && insertDate() },
    { id: 'time',        icon: '🕒', label: '時刻を挿入',         desc: '現在時刻を挿入',            keywords: ['time', 'now', '時刻'],                        action: () => typeof insertTime === 'function' && insertTime() },
    { id: 'datetime',    icon: '📆', label: '日時を挿入',         desc: '現在の日時を挿入',          keywords: ['datetime', 'timestamp', '日時'],              action: () => typeof insertDateTime === 'function' && insertDateTime() },
];

let slashMenuVisible = false;
let slashSelectedIndex = 0;
let slashFilteredCommands = [];
let slashTriggerContext = null; // { node: Text, slashOffset: number, endOffset: number }

/**
 * スラッシュコマンドメニューDOMを確保
 */
function ensureSlashCommandMenu() {
    let menu = document.getElementById('slashCommandMenu');
    if (menu) return menu;

    menu = document.createElement('div');
    menu.id = 'slashCommandMenu';
    menu.className = 'slash-command-menu';
    menu.style.display = 'none';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'スラッシュコマンド');

    // メニュークリックでエディタからフォーカスが外れないようにする
    menu.addEventListener('mousedown', (e) => {
        e.preventDefault();
    });

    document.body.appendChild(menu);
    return menu;
}

/**
 * 現在のキャレット位置がスラッシュコマンド入力中か判定
 */
function detectSlashTriggerAtCaret() {
    if (typeof editor === 'undefined' || !editor) return null;
    if (typeof isComposing !== 'undefined' && isComposing) return null;
    if (typeof isSourceModeActive === 'function' && isSourceModeActive()) return null;

    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;

    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    if (!editor.contains(node)) return null;

    // コードブロックや数式・Frontmatter・略語定義内では発動しない
    const parentEl = node.parentElement;
    if (parentEl && parentEl.closest('pre, code, .math-inline, .math-display, .frontmatter-block, .abbr-definitions-block, [contenteditable="false"]')) {
        return null;
    }

    const offset = range.startOffset;
    const textBefore = node.textContent.slice(0, offset);

    // 行頭または空白直後の "/" に続く英数字・日本語クエリ（スペースなし・最大24文字）にマッチ
    const match = textBefore.match(/(^|[\s\u00A0])\/([^\s/]{0,24})$/);
    if (!match) return null;

    const leadingLen = match[1].length;
    const slashOffset = textBefore.length - match[0].length + leadingLen;
    return {
        node,
        slashOffset,
        endOffset: offset,
        query: match[2],
    };
}

/**
 * クエリでコマンド一覧を絞り込む
 */
function filterSlashCommands(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return SLASH_COMMANDS.slice();
    return SLASH_COMMANDS.filter(cmd => {
        if (cmd.id.includes(q)) return true;
        if (cmd.label.toLowerCase().includes(q)) return true;
        if (cmd.desc.toLowerCase().includes(q)) return true;
        return cmd.keywords.some(kw => kw.toLowerCase().includes(q));
    });
}

/**
 * メニュー位置をキャレット直下（はみ出す場合は上）へ配置
 */
function positionSlashCommandMenu(menu) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;

    const range = sel.getRangeAt(0).cloneRange();
    range.collapse(true);
    let rect = range.getBoundingClientRect();

    if ((!rect || (rect.width === 0 && rect.height === 0)) && range.startContainer.parentElement) {
        rect = range.startContainer.parentElement.getBoundingClientRect();
    }
    if (!rect) return;

    const menuWidth = 270;
    const menuHeight = Math.min(320, Math.max(80, slashFilteredCommands.length * 44 + 12));

    let left = rect.left;
    let top = rect.bottom + 6;

    if (left + menuWidth > window.innerWidth - 12) {
        left = Math.max(12, window.innerWidth - menuWidth - 12);
    }
    if (top + menuHeight > window.innerHeight - 12) {
        top = Math.max(12, rect.top - menuHeight - 6);
    }

    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
}

/**
 * 選択行ハイライト更新
 */
function updateSlashMenuSelection() {
    const menu = document.getElementById('slashCommandMenu');
    if (!menu) return;
    const items = menu.querySelectorAll('.slash-command-item');
    items.forEach((el, idx) => {
        const isSelected = idx === slashSelectedIndex;
        el.classList.toggle('selected', isSelected);
        el.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        if (isSelected && typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ block: 'nearest' });
        }
    });
}

/**
 * スラッシュコマンドメニューを描画・表示
 */
function renderSlashCommandMenu(ctx) {
    const menu = ensureSlashCommandMenu();
    slashFilteredCommands = filterSlashCommands(ctx.query);

    if (slashFilteredCommands.length === 0) {
        hideSlashCommandMenu();
        return;
    }

    if (slashSelectedIndex >= slashFilteredCommands.length) {
        slashSelectedIndex = 0;
    }

    menu.innerHTML = '';
    slashFilteredCommands.forEach((cmd, idx) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'slash-command-item' + (idx === slashSelectedIndex ? ' selected' : '');
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', idx === slashSelectedIndex ? 'true' : 'false');
        item.setAttribute('data-command-id', cmd.id);

        const icon = document.createElement('span');
        icon.className = 'slash-command-icon';
        icon.textContent = cmd.icon;

        const textWrap = document.createElement('span');
        textWrap.className = 'slash-command-text';

        const label = document.createElement('span');
        label.className = 'slash-command-label';
        label.textContent = cmd.label;

        const desc = document.createElement('span');
        desc.className = 'slash-command-desc';
        desc.textContent = cmd.desc;

        textWrap.appendChild(label);
        textWrap.appendChild(desc);
        item.appendChild(icon);
        item.appendChild(textWrap);

        item.addEventListener('mouseenter', () => {
            slashSelectedIndex = idx;
            updateSlashMenuSelection();
        });

        item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            executeSlashCommand(cmd);
        });

        menu.appendChild(item);
    });

    slashTriggerContext = ctx;
    slashMenuVisible = true;
    menu.style.display = 'block';
    positionSlashCommandMenu(menu);
}

/**
 * スラッシュコマンドメニューを閉じる
 */
function hideSlashCommandMenu() {
    const menu = document.getElementById('slashCommandMenu');
    if (menu) {
        menu.style.display = 'none';
    }
    slashMenuVisible = false;
    slashTriggerContext = null;
    slashSelectedIndex = 0;
    slashFilteredCommands = [];
}

/**
 * 選択されたコマンドを実行（トリガーの "/query" 文字列を削除してから実行）
 */
function executeSlashCommand(cmd) {
    const ctx = slashTriggerContext;
    hideSlashCommandMenu();

    if (ctx && ctx.node && ctx.node.isConnected) {
        const sel = window.getSelection();
        const delRange = document.createRange();
        const safeStart = Math.max(0, Math.min(ctx.slashOffset, ctx.node.textContent.length));
        const safeEnd = Math.max(safeStart, Math.min(ctx.endOffset, ctx.node.textContent.length));
        delRange.setStart(ctx.node, safeStart);
        delRange.setEnd(ctx.node, safeEnd);
        delRange.deleteContents();
        delRange.collapse(true);
        if (sel) {
            sel.removeAllRanges();
            sel.addRange(delRange);
        }
    }

    if (typeof editor !== 'undefined' && editor) {
        editor.focus();
    }

    try {
        cmd.action();
    } catch (err) {
        console.error('[SlashCommand] コマンド実行に失敗:', cmd.id, err);
    }
}

/**
 * エディタ入力時にスラッシュコマンドメニューを更新
 */
function updateSlashCommandFromCaret() {
    const ctx = detectSlashTriggerAtCaret();
    if (!ctx) {
        if (slashMenuVisible) hideSlashCommandMenu();
        return;
    }
    if (!slashMenuVisible || !slashTriggerContext || slashTriggerContext.query !== ctx.query) {
        slashSelectedIndex = 0;
    }
    renderSlashCommandMenu(ctx);
}

/**
 * スラッシュコマンドの初期化
 */
function initSlashCommand() {
    if (typeof editor === 'undefined' || !editor) return;

    editor.addEventListener('input', () => {
        updateSlashCommandFromCaret();
    });

    // キャプチャフェーズでメニュー操作キーを優先処理
    document.addEventListener('keydown', (e) => {
        if (!slashMenuVisible) return;
        if (typeof isImeKeyEvent === 'function' && isImeKeyEvent(e)) return;

        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            hideSlashCommandMenu();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            if (slashFilteredCommands.length > 0) {
                slashSelectedIndex = (slashSelectedIndex + 1) % slashFilteredCommands.length;
                updateSlashMenuSelection();
            }
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            if (slashFilteredCommands.length > 0) {
                slashSelectedIndex = (slashSelectedIndex - 1 + slashFilteredCommands.length) % slashFilteredCommands.length;
                updateSlashMenuSelection();
            }
            return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            const target = slashFilteredCommands[slashSelectedIndex];
            if (target) {
                executeSlashCommand(target);
            }
        }
    }, true);

    // 外部クリックやスクロールで閉じる
    document.addEventListener('mousedown', (e) => {
        if (!slashMenuVisible) return;
        const menu = document.getElementById('slashCommandMenu');
        if (menu && !menu.contains(e.target)) {
            hideSlashCommandMenu();
        }
    });

    const container = document.querySelector('.editor-container');
    if (container) {
        container.addEventListener('scroll', () => {
            if (slashMenuVisible) hideSlashCommandMenu();
        }, { passive: true });
    }
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.initSlashCommand = initSlashCommand;
    window.hideSlashCommandMenu = hideSlashCommandMenu;
    window.updateSlashCommandFromCaret = updateSlashCommandFromCaret;
}
