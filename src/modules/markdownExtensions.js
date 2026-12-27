/**
 * SuMark Markdown 拡張モジュール (markdownExtensions.js)
 *
 * 1. GitHub 風コールアウト / アラート（> [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION]）
 * 2. YAML Frontmatter（ファイル先頭の --- ... --- メタデータブロック）
 *
 * グローバルスコープで動作（ESM未対応）
 * markdown.js / main.js より前に読み込むこと
 */

// ========== GitHub 風コールアウト定義 ==========
const CALLOUT_TYPES = {
    note:      { label: 'Note',      icon: 'ℹ️' },
    tip:       { label: 'Tip',       icon: '💡' },
    important: { label: 'Important', icon: '❗' },
    warning:   { label: 'Warning',   icon: '⚠️' },
    caution:   { label: 'Caution',   icon: '🚨' },
};

const CALLOUT_MARKER_REGEX = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*|\r?\n|$)/i;

/**
 * コールアウト種別を正規化
 */
function normalizeCalloutType(rawType) {
    const key = String(rawType || '').trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(CALLOUT_TYPES, key) ? key : 'note';
}

/**
 * コールアウトのヘッダーDOMを生成
 */
function createCalloutHeaderElement(type) {
    const normalized = normalizeCalloutType(type);
    const meta = CALLOUT_TYPES[normalized];

    const header = document.createElement('div');
    header.className = 'callout-header';
    header.setAttribute('contenteditable', 'false');

    const icon = document.createElement('span');
    icon.className = 'callout-icon';
    icon.textContent = meta.icon;

    const select = document.createElement('select');
    select.className = 'callout-type-select';
    select.title = 'コールアウトの種類を変更';
    Object.keys(CALLOUT_TYPES).forEach(key => {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = CALLOUT_TYPES[key].label;
        if (key === normalized) opt.selected = true;
        select.appendChild(opt);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'callout-delete-btn';
    delBtn.title = 'コールアウトを削除';
    delBtn.textContent = '×';

    header.appendChild(icon);
    header.appendChild(select);
    header.appendChild(delBtn);
    return header;
}

/**
 * コールアウトのヘッダーイベントをバインド
 */
function bindCalloutEvents(bq) {
    if (!bq) return;
    const type = normalizeCalloutType(bq.getAttribute('data-callout'));
    bq.setAttribute('data-callout', type);

    // クラス同期
    bq.classList.add('callout');
    Object.keys(CALLOUT_TYPES).forEach(k => bq.classList.remove('callout-' + k));
    bq.classList.add('callout-' + type);

    let header = bq.querySelector(':scope > .callout-header');
    if (!header) {
        header = createCalloutHeaderElement(type);
        bq.insertBefore(header, bq.firstChild);
    }

    const icon = header.querySelector('.callout-icon');
    const select = header.querySelector('.callout-type-select');
    const delBtn = header.querySelector('.callout-delete-btn');

    if (icon) {
        icon.textContent = CALLOUT_TYPES[type].icon;
    }

    if (select) {
        select.value = type;
        if (!select.__calloutBound) {
            select.addEventListener('change', () => {
                const nextType = normalizeCalloutType(select.value);
                bq.setAttribute('data-callout', nextType);
                Object.keys(CALLOUT_TYPES).forEach(k => bq.classList.remove('callout-' + k));
                bq.classList.add('callout-' + nextType);
                if (icon) icon.textContent = CALLOUT_TYPES[nextType].icon;
                if (typeof markModified === 'function') markModified();
                if (typeof saveEditorState === 'function') saveEditorState();
            });
            select.__calloutBound = true;
        }
    }

    if (delBtn && !delBtn.__calloutBound) {
        delBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const nextEl = bq.nextElementSibling;
            bq.remove();
            if (typeof editor !== 'undefined' && editor && editor.children.length === 0) {
                editor.innerHTML = '<p><br></p>';
            }
            if (nextEl && typeof setCursorTo === 'function') {
                setCursorTo(nextEl);
            }
            if (typeof markModified === 'function') markModified();
            if (typeof saveEditorState === 'function') saveEditorState();
        });
        delBtn.__calloutBound = true;
    }
}

/**
 * 通常の blockquote が GitHub アラート構文（[!NOTE] 等）ならコールアウトへ変換する
 */
function upgradeBlockquoteToCalloutIfMatched(bq) {
    if (!bq || bq.tagName !== 'BLOCKQUOTE') return false;

    if (bq.hasAttribute('data-callout')) {
        bindCalloutEvents(bq);
        return true;
    }

    const firstP = bq.querySelector(':scope > p');
    if (!firstP) return false;

    // 先頭テキストノードを確認
    const firstNode = firstP.firstChild;
    if (!firstNode || firstNode.nodeType !== Node.TEXT_NODE) return false;

    const rawText = firstNode.textContent || '';
    const match = rawText.match(CALLOUT_MARKER_REGEX);
    if (!match) return false;

    const type = normalizeCalloutType(match[1]);

    // マーカー部分を除去
    const restText = rawText.slice(match[0].length);
    if (restText) {
        firstNode.textContent = restText;
    } else {
        firstNode.remove();
        // マーカー直後の <br>（marked の breaks: true による改行）も除去
        if (firstP.firstChild && firstP.firstChild.nodeName === 'BR') {
            firstP.firstChild.remove();
        }
    }

    // 先頭 <p> が空になった場合は除去
    if (!firstP.childNodes.length || (firstP.childNodes.length === 1 && firstP.textContent.trim() === '' && !firstP.querySelector('img, br'))) {
        firstP.remove();
    }

    // 残りの子要素を .callout-body でラップ
    const body = document.createElement('div');
    body.className = 'callout-body';
    while (bq.firstChild) {
        body.appendChild(bq.firstChild);
    }
    if (!body.children.length) {
        const emptyP = document.createElement('p');
        emptyP.innerHTML = '<br>';
        body.appendChild(emptyP);
    }

    bq.setAttribute('data-callout', type);
    bq.appendChild(createCalloutHeaderElement(type));
    bq.appendChild(body);
    bindCalloutEvents(bq);
    return true;
}

/**
 * エディタ内のすべてのコールアウトをセットアップ・復元する
 */
function setupCalloutBlocks(root) {
    const target = root || (typeof editor !== 'undefined' ? editor : null);
    if (!target) return;

    target.querySelectorAll('blockquote').forEach(bq => {
        upgradeBlockquoteToCalloutIfMatched(bq);
    });
}

/**
 * ツールバー等から新規コールアウトを挿入する
 * @param {string} type - note | tip | important | warning | caution
 */
function insertCallout(type = 'note') {
    if (typeof editor === 'undefined' || !editor) return;

    // テーブルセル内ではブロック要素挿入を禁止
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
        const anchor = sel.getRangeAt(0).startContainer;
        const el = anchor.nodeType === 1 ? anchor : anchor.parentElement;
        if (el && el.closest && el.closest('td, th')) {
            if (typeof showWarn === 'function') {
                showWarn('テーブルセル内にはコールアウトを挿入できません');
            }
            return;
        }
    }

    const normalized = normalizeCalloutType(type);
    const selectedText = sel && !sel.isCollapsed ? sel.toString().trim() : '';

    const bq = document.createElement('blockquote');
    bq.className = 'callout callout-' + normalized;
    bq.setAttribute('data-callout', normalized);
    bq.appendChild(createCalloutHeaderElement(normalized));

    const body = document.createElement('div');
    body.className = 'callout-body';
    const p = document.createElement('p');
    if (selectedText) {
        p.textContent = selectedText;
    } else {
        p.innerHTML = '<br>';
    }
    body.appendChild(p);
    bq.appendChild(body);

    const afterP = document.createElement('p');
    afterP.innerHTML = '<br>';

    // 現在のブロックの直後（またはエディタ末尾）へ挿入
    let inserted = false;
    if (sel && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        const block = typeof getParentBlock === 'function' ? getParentBlock(range.startContainer) : null;
        if (block && block.parentNode === editor) {
            if (selectedText) {
                range.deleteContents();
            }
            editor.insertBefore(bq, block.nextSibling);
            editor.insertBefore(afterP, bq.nextSibling);
            inserted = true;
        }
    }
    if (!inserted) {
        editor.appendChild(bq);
        editor.appendChild(afterP);
    }

    bindCalloutEvents(bq);

    // カーソルをコールアウト本文へ移動
    editor.focus();
    const newRange = document.createRange();
    if (selectedText) {
        newRange.selectNodeContents(p);
        newRange.collapse(false);
    } else {
        newRange.setStart(p, 0);
        newRange.collapse(true);
    }
    if (sel) {
        sel.removeAllRanges();
        sel.addRange(newRange);
    }
    if (typeof scrollElementIntoEditorView === 'function') {
        scrollElementIntoEditorView(bq);
    }

    if (typeof markModified === 'function') markModified();
    if (typeof saveEditorState === 'function') saveEditorState();
}

/**
 * コールアウト要素を GitHub アラート形式の Markdown へ変換
 */
function serializeCalloutToMarkdown(node, tdService) {
    const type = normalizeCalloutType(node.getAttribute('data-callout')).toUpperCase();
    const bodyEl = node.querySelector(':scope > .callout-body');

    let innerMd = '';
    if (bodyEl) {
        innerMd = tdService.turndown(bodyEl.innerHTML).trim();
    } else {
        const temp = document.createElement('div');
        Array.from(node.childNodes).forEach(child => {
            if (!(child.nodeType === 1 && child.classList && child.classList.contains('callout-header'))) {
                temp.appendChild(child.cloneNode(true));
            }
        });
        innerMd = tdService.turndown(temp.innerHTML).trim();
    }

    if (!innerMd) {
        return '\n> [!' + type + ']\n';
    }

    const quotedLines = innerMd
        .split('\n')
        .map(line => (line.trim() === '' ? '>' : '> ' + line))
        .join('\n');

    return '\n> [!' + type + ']\n' + quotedLines + '\n';
}

// ========== YAML Frontmatter 対応 ==========

/**
 * Markdown 先頭の YAML Frontmatter を抽出する
 * @param {string} md
 * @returns {{ frontmatter: string|null, body: string }}
 */
function extractYamlFrontmatter(md) {
    if (typeof md !== 'string' || !md) {
        return { frontmatter: null, body: md || '' };
    }

    // 先頭 BOM を除去しつつ判定
    const normalized = md.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const match = normalized.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
    if (!match) {
        return { frontmatter: null, body: md };
    }

    const yamlContent = match[1];
    // 完全に空の "---\n---" は水平線と区別がつかないため除外
    if (!yamlContent.trim()) {
        return { frontmatter: null, body: md };
    }

    const restBody = normalized.slice(match[0].length);
    return {
        frontmatter: yamlContent,
        body: restBody,
    };
}

/**
 * Frontmatter の要約プレビュー文字列を生成
 */
function buildFrontmatterPreview(yamlText) {
    const lines = String(yamlText || '').split('\n').filter(l => l.trim().length > 0);
    if (lines.length === 0) return '空のメタデータ';

    const titleLine = lines.find(l => /^title\s*:/i.test(l.trim()));
    const first = (titleLine || lines[0]).trim();
    const short = first.length > 48 ? first.slice(0, 48) + '…' : first;
    return `${short} (${lines.length}行)`;
}

/**
 * Frontmatter ブロック要素を生成
 */
function createFrontmatterElement(yamlText, openByDefault = false) {
    const raw = String(yamlText || '');
    const details = document.createElement('details');
    details.className = 'frontmatter-block';
    details.setAttribute('data-frontmatter', 'true');
    details.setAttribute('data-frontmatter-raw', raw);
    if (openByDefault) {
        details.setAttribute('open', '');
    }

    const summary = document.createElement('summary');
    summary.className = 'frontmatter-summary';
    summary.setAttribute('contenteditable', 'false');

    const badge = document.createElement('span');
    badge.className = 'frontmatter-badge';
    badge.textContent = 'YAML';

    const label = document.createElement('span');
    label.className = 'frontmatter-label';
    label.textContent = 'Frontmatter';

    const preview = document.createElement('span');
    preview.className = 'frontmatter-preview';
    preview.textContent = buildFrontmatterPreview(raw);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'frontmatter-delete-btn';
    delBtn.title = 'Frontmatterを削除';
    delBtn.textContent = '×';

    summary.appendChild(badge);
    summary.appendChild(label);
    summary.appendChild(preview);
    summary.appendChild(delBtn);

    const wrap = document.createElement('div');
    wrap.className = 'frontmatter-editor-wrap';
    wrap.setAttribute('contenteditable', 'false');

    const textarea = document.createElement('textarea');
    textarea.className = 'frontmatter-textarea';
    textarea.setAttribute('spellcheck', 'false');
    textarea.setAttribute('placeholder', 'title: ドキュメントタイトル\ndate: 2026-01-01');
    const lineCount = Math.max(3, Math.min(20, raw.split('\n').length + 1));
    textarea.setAttribute('rows', String(lineCount));
    textarea.value = raw;
    textarea.textContent = raw;

    wrap.appendChild(textarea);
    details.appendChild(summary);
    details.appendChild(wrap);

    bindFrontmatterEvents(details);
    return details;
}

/**
 * Frontmatter ブロックのイベントをバインド（タブ切替後の復元にも対応）
 */
function bindFrontmatterEvents(details) {
    if (!details) return;

    const textarea = details.querySelector('.frontmatter-textarea');
    const preview = details.querySelector('.frontmatter-preview');
    const delBtn = details.querySelector('.frontmatter-delete-btn');
    const rawAttr = details.getAttribute('data-frontmatter-raw');

    if (textarea) {
        // タブ復元時に DOMPurify 後の textContent と data-frontmatter-raw を同期
        if (typeof rawAttr === 'string' && textarea.value !== rawAttr) {
            textarea.value = rawAttr;
        }
        const updateHeight = () => {
            const lines = textarea.value.split('\n').length;
            textarea.rows = Math.max(3, Math.min(20, lines + 1));
        };
        updateHeight();

        if (!textarea.__frontmatterBound) {
            textarea.addEventListener('input', () => {
                details.setAttribute('data-frontmatter-raw', textarea.value);
                textarea.textContent = textarea.value;
                if (preview) {
                    preview.textContent = buildFrontmatterPreview(textarea.value);
                }
                updateHeight();
                if (typeof markModified === 'function') markModified();
            });
            textarea.addEventListener('keydown', (e) => {
                // Tab キーで2スペースインデントを挿入（YAML編集しやすくする）
                if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    const start = textarea.selectionStart;
                    const end = textarea.selectionEnd;
                    textarea.value = textarea.value.slice(0, start) + '  ' + textarea.value.slice(end);
                    textarea.selectionStart = textarea.selectionEnd = start + 2;
                    textarea.dispatchEvent(new Event('input', { bubbles: true }));
                }
            });
            textarea.__frontmatterBound = true;
        }
    }

    if (delBtn && !delBtn.__frontmatterBound) {
        delBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            details.remove();
            if (typeof editor !== 'undefined' && editor && editor.children.length === 0) {
                editor.innerHTML = '<p><br></p>';
            }
            if (typeof markModified === 'function') markModified();
            if (typeof saveEditorState === 'function') saveEditorState();
        });
        delBtn.__frontmatterBound = true;
    }
}

/**
 * エディタ内の既存 Frontmatter ブロックをセットアップ（タブ切替復元時など）
 */
function setupFrontmatterBlocks(root) {
    const target = root || (typeof editor !== 'undefined' ? editor : null);
    if (!target) return;

    target.querySelectorAll('details.frontmatter-block').forEach(details => {
        bindFrontmatterEvents(details);
    });
}

/**
 * ツールバーから YAML Frontmatter を挿入（既存がある場合は開いてフォーカス）
 */
function insertFrontmatter() {
    if (typeof editor === 'undefined' || !editor) return;

    const existing = editor.querySelector('details.frontmatter-block');
    if (existing) {
        existing.setAttribute('open', '');
        const ta = existing.querySelector('.frontmatter-textarea');
        if (ta) ta.focus();
        return;
    }

    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const defaultYaml = `title: \ndate: ${yyyy}-${mm}-${dd}\ntags: []`;

    const fmEl = createFrontmatterElement(defaultYaml, true);
    editor.insertBefore(fmEl, editor.firstChild);

    if (editor.children.length === 1) {
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        editor.appendChild(p);
    }

    const ta = fmEl.querySelector('.frontmatter-textarea');
    if (ta) {
        ta.focus();
        ta.selectionStart = ta.selectionEnd = 'title: '.length;
    }

    if (typeof markModified === 'function') markModified();
    if (typeof saveEditorState === 'function') saveEditorState();
}

/**
 * Frontmatter 要素から Markdown の先頭ブロック文字列を生成
 */
function serializeFrontmatterToMarkdown(node) {
    const textarea = node.querySelector('.frontmatter-textarea');
    const raw = textarea ? textarea.value : (node.getAttribute('data-frontmatter-raw') || '');
    const cleaned = String(raw).replace(/\r\n/g, '\n').replace(/\n+$/, '');
    if (!cleaned.trim()) return '';
    return '---\n' + cleaned + '\n---\n\n';
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.setupCalloutBlocks = setupCalloutBlocks;
    window.insertCallout = insertCallout;
    window.extractYamlFrontmatter = extractYamlFrontmatter;
    window.createFrontmatterElement = createFrontmatterElement;
    window.setupFrontmatterBlocks = setupFrontmatterBlocks;
    window.insertFrontmatter = insertFrontmatter;
}
