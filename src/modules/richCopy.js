/**
 * SuMark リッチテキスト（HTML）コピー & クリーンコピーモジュール (richCopy.js)
 *
 * 1. copyAsRichText(): 選択範囲（未選択時は文書全体）からエディタ UI 部品を除去し、
 *    ライトテーマ基準の軽量インラインスタイル＋ローカル画像 Base64 埋め込み済みの
 *    クリーンな HTML とプレーンテキストをクリップボードへ書き込む（Cmd/Ctrl+Shift+C / ツールバー）。
 * 2. setupCleanCopyHandler(): 通常の Cmd/Ctrl+C でエディタ UI 部品（Copy ボタン、行番号、
 *    削除ボタン、コールアウトの select 等）が選択範囲に含まれる場合に自動で除去してコピーする。
 *
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const RICH_COPY_UI_STRIP_SELECTOR = [
    '.code-copy-container',
    '.code-copy-btn',
    '.code-wrap-btn',
    '.code-lang-select',
    '.code-block-toolbar',
    '.line-numbers-gutter',
    '.image-resize-handle',
    '.image-copy-btn',
    '.toc-delete-btn',
    '.toggle-delete-btn',
    '.callout-delete-btn',
    '.frontmatter-delete-btn',
    '.abbr-delete-btn',
    '.footnote-backref',
].join(', ');

const RICH_COPY_META_BLOCK_SELECTOR = 'details.frontmatter-block, details.abbr-definitions-block';

const RICH_COPY_CALLOUT_STYLES = {
    note:      { border: '#0969da', bg: '#f0f7ff', label: 'Note',      icon: 'ℹ️' },
    tip:       { border: '#1a7f37', bg: '#f0fdf4', label: 'Tip',       icon: '💡' },
    important: { border: '#8250df', bg: '#f5f3ff', label: 'Important', icon: '❗' },
    warning:   { border: '#9a6700', bg: '#fffbeb', label: 'Warning',   icon: '⚠️' },
    caution:   { border: '#cf222e', bg: '#fef2f2', label: 'Caution',   icon: '🚨' },
};

/**
 * 既存 style 属性を壊さずにインラインスタイルを先頭へ追記（既存の明示 style を優先）
 */
function prependInlineStyle(el, styleRule) {
    if (!el || !styleRule) return;
    const existing = el.getAttribute('style') || '';
    el.setAttribute('style', existing ? `${styleRule}; ${existing}` : styleRule);
}

/**
 * コールアウトヘッダー内の <select> を通常のラベルテキストへ変換
 */
function normalizeCalloutHeadersForCopy(root) {
    if (!root) return;
    root.querySelectorAll('blockquote.callout').forEach(bq => {
        const type = (bq.getAttribute('data-callout') || 'note').toLowerCase();
        const meta = RICH_COPY_CALLOUT_STYLES[type] || RICH_COPY_CALLOUT_STYLES.note;
        const header = bq.querySelector(':scope > .callout-header');
        if (header) {
            const p = document.createElement('p');
            p.setAttribute('data-callout-label', type);
            p.style.cssText = 'margin:0 0 6px 0;font-weight:700;color:#1f2328;';
            p.textContent = `${meta.icon} ${meta.label}`;
            header.replaceWith(p);
        }
    });

    // 選択範囲がコールアウトの一部（ヘッダーのみ含む等）だった場合のフォールバック
    root.querySelectorAll('.callout-header').forEach(header => {
        const select = header.querySelector('.callout-type-select');
        const icon = header.querySelector('.callout-icon');
        const labelText = select && select.options && select.selectedIndex >= 0
            ? select.options[select.selectedIndex].textContent
            : (select ? select.value : '');
        const iconText = icon ? icon.textContent : '';
        const span = document.createElement('strong');
        span.textContent = `${iconText} ${labelText}`.trim();
        header.replaceWith(span);
    });
}

/**
 * ライトテーマ基準の軽量インラインスタイルを各要素へ付与する
 */
function applyLightInlineStylesForRichCopy(root) {
    if (!root) return;

    const headingStyles = {
        H1: 'font-size:1.8em;font-weight:700;margin:20px 0 12px 0;padding-bottom:6px;border-bottom:2px solid #eaecef;color:#1f2328;line-height:1.3',
        H2: 'font-size:1.45em;font-weight:700;margin:18px 0 10px 0;padding-bottom:4px;border-bottom:1px solid #eaecef;color:#1f2328;line-height:1.3',
        H3: 'font-size:1.2em;font-weight:700;margin:16px 0 8px 0;color:#1f2328;line-height:1.35',
        H4: 'font-size:1.05em;font-weight:700;margin:14px 0 6px 0;color:#1f2328',
        H5: 'font-size:0.95em;font-weight:700;margin:12px 0 6px 0;color:#1f2328',
        H6: 'font-size:0.9em;font-weight:700;margin:12px 0 6px 0;color:#57606a',
    };

    Object.keys(headingStyles).forEach(tag => {
        root.querySelectorAll(tag.toLowerCase()).forEach(el => {
            prependInlineStyle(el, headingStyles[tag]);
        });
    });

    root.querySelectorAll('p').forEach(el => {
        if (!el.hasAttribute('data-callout-label')) {
            prependInlineStyle(el, 'margin:0 0 10px 0;line-height:1.7;color:#1f2328');
        }
    });

    root.querySelectorAll('a').forEach(el => {
        prependInlineStyle(el, 'color:#0969da;text-decoration:underline');
    });

    root.querySelectorAll('ul, ol').forEach(el => {
        prependInlineStyle(el, 'margin:0 0 12px 0;padding-left:24px');
    });

    root.querySelectorAll('li').forEach(el => {
        prependInlineStyle(el, 'margin:0 0 4px 0;line-height:1.6');
    });

    root.querySelectorAll('blockquote').forEach(el => {
        if (el.classList.contains('callout')) {
            const type = (el.getAttribute('data-callout') || 'note').toLowerCase();
            const meta = RICH_COPY_CALLOUT_STYLES[type] || RICH_COPY_CALLOUT_STYLES.note;
            prependInlineStyle(
                el,
                `margin:0 0 14px 0;padding:10px 14px;border-left:4px solid ${meta.border};background-color:${meta.bg};color:#1f2328;border-radius:0 6px 6px 0`
            );
        } else {
            prependInlineStyle(
                el,
                'margin:0 0 14px 0;padding:6px 14px;color:#57606a;border-left:4px solid #4a9eff;background-color:#f8f9fa'
            );
        }
    });

    root.querySelectorAll('pre').forEach(el => {
        prependInlineStyle(
            el,
            'margin:0 0 14px 0;padding:12px 14px;background-color:#f6f8fa;border:1px solid #d0d7de;border-radius:6px;font-family:Menlo,Monaco,Consolas,monospace;font-size:13px;line-height:1.5;color:#1f2328;white-space:pre-wrap;overflow-x:auto'
        );
    });

    root.querySelectorAll('code').forEach(el => {
        if (el.closest('pre')) {
            prependInlineStyle(
                el,
                'background-color:transparent;color:#1f2328;padding:0;font-family:Menlo,Monaco,Consolas,monospace;font-size:13px'
            );
        } else {
            prependInlineStyle(
                el,
                'background-color:#f6f8fa;color:#c7254e;padding:2px 5px;border-radius:4px;font-family:Menlo,Monaco,Consolas,monospace;font-size:90%'
            );
        }
    });

    root.querySelectorAll('table').forEach(el => {
        prependInlineStyle(el, 'border-collapse:collapse;margin:0 0 14px 0;font-size:14px');
    });

    root.querySelectorAll('th, td').forEach(el => {
        const isTh = el.tagName === 'TH';
        prependInlineStyle(
            el,
            isTh
                ? 'border:1px solid #d0d7de;padding:6px 12px;background-color:#f6f8fa;font-weight:700;color:#1f2328'
                : 'border:1px solid #d0d7de;padding:6px 12px;color:#1f2328'
        );
    });

    root.querySelectorAll('hr').forEach(el => {
        prependInlineStyle(el, 'border:none;border-top:1px solid #d0d7de;margin:16px 0');
    });

    root.querySelectorAll('mark').forEach(el => {
        prependInlineStyle(el, 'background-color:#fff3a3;color:#1f2328;padding:1px 4px;border-radius:3px');
    });

    root.querySelectorAll('sup').forEach(el => {
        prependInlineStyle(el, 'font-size:75%;vertical-align:super;line-height:0');
    });

    root.querySelectorAll('sub').forEach(el => {
        prependInlineStyle(el, 'font-size:75%;vertical-align:sub;line-height:0');
    });

    root.querySelectorAll('dl').forEach(el => {
        prependInlineStyle(el, 'margin:0 0 14px 0;padding:0');
    });

    root.querySelectorAll('dt').forEach(el => {
        prependInlineStyle(el, 'font-weight:700;margin-top:8px;margin-bottom:4px;color:#1f2328');
    });

    root.querySelectorAll('dd').forEach(el => {
        prependInlineStyle(el, 'margin:0 0 6px 0;padding-left:14px;border-left:2px solid #d0d7de;color:#424a53');
    });

    root.querySelectorAll('abbr').forEach(el => {
        prependInlineStyle(el, 'text-decoration:underline dotted #6e7781');
    });

    root.querySelectorAll('img').forEach(el => {
        prependInlineStyle(el, 'max-width:100%;height:auto');
    });

    root.querySelectorAll('.footnotes-section').forEach(el => {
        prependInlineStyle(el, 'margin-top:24px;font-size:90%;color:#57606a');
    });
}

/**
 * タスクリストの <input type="checkbox"> を外部アプリでも崩れない ☑ / ☐ 記号へ変換
 */
function convertTaskCheckboxesForRichCopy(root) {
    if (!root) return;
    root.querySelectorAll('li.task-list-item, li').forEach(li => {
        const cb = li.querySelector(':scope > input[type="checkbox"]');
        if (!cb) return;
        const checked = !!(cb.checked || cb.hasAttribute('checked'));
        const marker = document.createTextNode(checked ? '☑ ' : '☐ ');
        cb.replaceWith(marker);
        prependInlineStyle(li, 'list-style:none');
    });
}

/**
 * ローカル画像（blob: / asset:// / http://asset.localhost/ / data-resolved-path）を Base64 埋め込みへ変換
 */
async function embedLocalImagesForRichCopy(root) {
    if (!root) return;
    const imgs = root.querySelectorAll('img');
    for (const img of imgs) {
        try {
            const srcAttr = img.getAttribute('src') || '';
            if (!srcAttr || srcAttr.startsWith('data:')) continue;

            if (srcAttr.startsWith('blob:')) {
                try {
                    const resp = await fetch(srcAttr);
                    if (resp.ok) {
                        const blob = await resp.blob();
                        const buf = await blob.arrayBuffer();
                        const bytes = new Uint8Array(buf);
                        let binary = '';
                        const chunkSize = 8192;
                        for (let i = 0; i < bytes.length; i += chunkSize) {
                            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
                        }
                        img.setAttribute('src', `data:${blob.type || 'image/png'};base64,${btoa(binary)}`);
                        continue;
                    }
                } catch (_) { /* フォールバックへ */ }
            }

            let imgFilePath = img.getAttribute('data-resolved-path') || null;
            if (!imgFilePath && typeof assetUrlToAbsPath === 'function') {
                imgFilePath = assetUrlToAbsPath(srcAttr);
            }
            if (!imgFilePath) continue;

            if (window.__TAURI__ && typeof invoke === 'function') {
                const res = await invoke('read_image_file', { path: imgFilePath });
                if (res && res.ok && res.base64) {
                    img.setAttribute('src', `data:${res.mimeType || 'image/png'};base64,${res.base64}`);
                    continue;
                }
            }
        } catch (err) {
            console.warn('[RichCopy] Image embed skipped:', err);
        }
    }
}

/**
 * コピー用コンテナから SuMark 内部属性・UI 要素を除去しクリーンな HTML を生成
 */
function cleanDomForCopy(container, { forRichText = false } = {}) {
    if (!container) return;

    // 1. UI 要素を除去
    container.querySelectorAll(RICH_COPY_UI_STRIP_SELECTOR).forEach(el => el.remove());

    // 2. リッチテキストコピー時は Frontmatter・略語定義メタブロックも除外
    if (forRichText) {
        container.querySelectorAll(RICH_COPY_META_BLOCK_SELECTOR).forEach(el => el.remove());
    }

    // 3. 自動復元画像の赤枠マーカーを除去
    if (typeof clearRecoveredImageMarkers === 'function') {
        clearRecoveredImageMarkers(container);
    }

    // 4. コールアウトヘッダー内の <select> を通常のラベルへ変換
    normalizeCalloutHeadersForCopy(container);

    // 5. リッチテキストコピー時のみ: タスクチェックボックス記号化・ライトテーマスタイル適用・内部属性掃除
    if (forRichText) {
        convertTaskCheckboxesForRichCopy(container);
        applyLightInlineStylesForRichCopy(container);

        container.querySelectorAll('[contenteditable]').forEach(el => {
            el.removeAttribute('contenteditable');
        });
        container.querySelectorAll('img').forEach(img => {
            img.removeAttribute('data-orig-src');
            img.removeAttribute('data-resolved-path');
            img.removeAttribute('data-path-recovered');
            img.removeAttribute('data-recovered-orig-title');
        });
    }
}

/**
 * クローンした要素からプレーンテキストを抽出（ZWSP を除去）
 * テーブル要素のセル内改行は TSV として壊れないよう RFC 4180 形式でクォートする
 */
function extractPlainTextFromContainer(container) {
    if (!container) return '';

    const tables = container.querySelectorAll('table');
    if (tables.length === 1 && container.children.length === 1 && container.firstElementChild === tables[0]) {
        const rows = Array.from(tables[0].querySelectorAll('tr'));
        return rows.map(tr => {
            const cells = Array.from(tr.querySelectorAll('th, td'));
            return cells.map(cell => {
                const clone = cell.cloneNode(true);
                clone.querySelectorAll('br').forEach(br => br.replaceWith(document.createTextNode('\n')));
                const text = (clone.textContent || '')
                    .replace(/\u200B/g, '')
                    .replace(/\u00A0/g, ' ')
                    .replace(/\n+$/, '')
                    .trim();
                if (/[\t\n"]/.test(text)) {
                    return '"' + text.replace(/"/g, '""') + '"';
                }
                return text;
            }).join('\t');
        }).join('\n');
    }

    return (container.innerText || container.textContent || '')
        .replace(/\u200B/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * 指定要素をリッチテキスト（ライトテーマ基準の軽量インラインスタイル付きクリーン HTML）へ整形して返す。
 * テーブル矩形選択コピー等からも共通利用される。
 * @param {HTMLElement} element
 * @returns {string}
 */
function buildRichHtmlFromElement(element) {
    if (!element) return '';
    const wrapper = document.createElement('div');
    wrapper.setAttribute(
        'style',
        "font-family:'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f2328;line-height:1.7;font-size:14px;"
    );
    wrapper.appendChild(element);
    cleanDomForCopy(wrapper, { forRichText: true });
    return wrapper.outerHTML;
}

/**
 * 通常の Cmd/Ctrl+C で、エディタ専用 UI 部品を除去したクリーンな text/html と text/plain の
 * 両方をクリップボードへ書き込むハンドラを登録する（macOS / Windows / Linux 共通）。
 */
function setupCleanCopyHandler(editorEl) {
    const target = editorEl || (typeof editor !== 'undefined' ? editor : document.getElementById('editor'));
    if (!target || target.__sumarkCleanCopyBound) return;

    target.addEventListener('copy', (e) => {
        if (e.defaultPrevented) return;
        // テーブルの複数セル矩形選択コピーは tableManager.js 側へ委譲（HTML+TSV両対応）
        if (typeof isMultiCellRectSelectionActive === 'function' && isMultiCellRectSelectionActive()) {
            return;
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
        const range = sel.getRangeAt(0);
        if (!target.contains(range.commonAncestorContainer)) return;

        // コードブロック内部や単一テーブルセル内の単純テキスト選択時は、標準コピーを維持する
        // （ただし UI 部品やインライン装飾要素を含む場合はクリーンコピーへ通す）
        const commonEl = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? range.commonAncestorContainer
            : range.commonAncestorContainer.parentElement;
        const insideSingleCodeBlock = !!(commonEl && commonEl.closest('pre code'));
        const insideSingleTableCell = !!(commonEl && commonEl.closest('td, th'));

        const wrapper = document.createElement('div');
        wrapper.setAttribute(
            'style',
            "font-family:'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f2328;line-height:1.7;font-size:14px;"
        );
        wrapper.appendChild(range.cloneContents());

        const hasUiArtifacts = !!(
            wrapper.querySelector(RICH_COPY_UI_STRIP_SELECTOR) ||
            wrapper.querySelector('.callout-type-select') ||
            wrapper.querySelector('.callout-header')
        );

        if (insideSingleCodeBlock && !hasUiArtifacts) {
            return;
        }
        if (insideSingleTableCell && !hasUiArtifacts && wrapper.querySelectorAll('*').length === 0) {
            return;
        }

        cleanDomForCopy(wrapper, { forRichText: !insideSingleCodeBlock });

        const cleanHtml = insideSingleCodeBlock ? wrapper.innerHTML : wrapper.outerHTML;
        const cleanText = extractPlainTextFromContainer(wrapper);

        if (e.clipboardData) {
            e.clipboardData.setData('text/html', cleanHtml);
            e.clipboardData.setData('text/plain', cleanText);
            e.preventDefault();
        }
    });

    target.__sumarkCleanCopyBound = true;
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.buildRichHtmlFromElement = buildRichHtmlFromElement;
    window.setupCleanCopyHandler = setupCleanCopyHandler;
}
