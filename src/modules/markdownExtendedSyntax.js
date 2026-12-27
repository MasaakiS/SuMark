/**
 * SuMark Markdown 拡張構文モジュール (markdownExtendedSyntax.js)
 *
 * 以下の 6 つの拡張 Markdown 構文を、コードブロック保護と双方向ラウンドトリップを
 * 維持したままサポートする:
 *   1. ハイライト: ==強調テキスト== → <mark>
 *   2. 上付き文字: ^上付き^ → <sup>
 *   3. 下付き文字: ~下付き~ → <sub>（~~取り消し線~~とは厳密分離）
 *   4. 脚注: [^1] / [^1]: 脚注テキスト（クリックジャンプ＋ツールチップ＋往復保持）
 *   5. 定義リスト: 用語\n: 定義 → <dl><dt><dd>
 *   6. 略語: *[HTML]: Hyper Text Markup Language → <abbr title="..."> ＋ 編集用メタブロック
 *
 * グローバルスコープで動作（ESM未対応）
 * markdown.js / main.js より前に読み込むこと
 */

let markedExtendedSyntaxRegistered = false;

// パース中のアクティブな脚注コンテキスト（setMarkdown 内で設定・クリア）
let activeFootnoteDefs = null;   // Map<string, string>
let activeFootnoteOrder = [];    // string[] (参照出現順)

/**
 * HTML 属性値用の簡易エスケープ
 */
function escapeExtendedAttr(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * DOM ID として安全な文字列へ正規化
 */
function toSafeDomId(id) {
    return String(id || '')
        .trim()
        .replace(/[^A-Za-z0-9_-]/g, (ch) => '_' + ch.charCodeAt(0).toString(16) + '_');
}

// =====================================================
// 1. 脚注の抽出・コンテキスト管理・DOM 生成・復元
// =====================================================

/**
 * Markdown から脚注定義（[^id]: ...）をコードブロック保護下で抽出する。
 * 4スペースまたはタブでインデントされた継続行にも対応。
 * @param {string} md
 * @returns {{ body: string, definitions: Map<string, string>, defOrder: string[] }}
 */
function extractFootnotes(md) {
    const definitions = new Map();
    const defOrder = [];

    if (typeof md !== 'string' || !md) {
        return { body: md || '', definitions, defOrder };
    }

    const body = typeof transformOutsideCodeBlocks === 'function'
        ? transformOutsideCodeBlocks(md, (text) => _extractFootnotesFromProtected(text, definitions, defOrder))
        : _extractFootnotesFromProtected(md, definitions, defOrder);

    return { body, definitions, defOrder };
}

function _extractFootnotesFromProtected(text, definitions, defOrder) {
    const lines = text.split('\n');
    const outLines = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const lineNoCr = line.endsWith('\r') ? line.slice(0, -1) : line;
        const defMatch = lineNoCr.match(/^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/);

        if (defMatch) {
            const id = defMatch[1];
            const contentLines = [defMatch[2]];
            i++;

            // 継続行（4スペースまたはタブインデント、または空行の後にインデント行が続く場合）を収集
            while (i < lines.length) {
                const nextLine = lines[i];
                const nextNoCr = nextLine.endsWith('\r') ? nextLine.slice(0, -1) : nextLine;

                if (/^(?: {4}|\t)/.test(nextNoCr)) {
                    contentLines.push(nextNoCr.replace(/^(?: {4}|\t)/, ''));
                    i++;
                } else if (nextNoCr.trim() === '') {
                    // 空行の先読み: 次の非空行がインデントされていれば継続
                    let lookahead = i + 1;
                    while (lookahead < lines.length) {
                        const la = lines[lookahead].endsWith('\r')
                            ? lines[lookahead].slice(0, -1)
                            : lines[lookahead];
                        if (la.trim() !== '') break;
                        lookahead++;
                    }
                    if (lookahead < lines.length) {
                        const la = lines[lookahead].endsWith('\r')
                            ? lines[lookahead].slice(0, -1)
                            : lines[lookahead];
                        if (/^(?: {4}|\t)/.test(la)) {
                            contentLines.push('');
                            i++;
                            continue;
                        }
                    }
                    break;
                } else {
                    break;
                }
            }

            if (!definitions.has(id)) {
                defOrder.push(id);
            }
            definitions.set(id, contentLines.join('\n').trim());
        } else {
            outLines.push(line);
            i++;
        }
    }

    return outLines.join('\n');
}

function setActiveFootnoteContext(definitions) {
    activeFootnoteDefs = definitions instanceof Map && definitions.size > 0 ? definitions : null;
    activeFootnoteOrder = [];
}

function getActiveFootnoteOrder() {
    return activeFootnoteOrder.slice();
}

function clearActiveFootnoteContext() {
    activeFootnoteDefs = null;
    activeFootnoteOrder = [];
}

/**
 * 脚注本文を安全な HTML に変換して DOM へ追加する
 */
function renderFootnoteContentHtml(rawMarkdown) {
    const text = String(rawMarkdown || '');
    if (typeof marked !== 'undefined' && typeof marked.parseInline === 'function') {
        // 複数行は <br> で繋ぐ
        const html = text
            .split('\n')
            .map(line => marked.parseInline(line))
            .join('<br>');
        if (typeof DOMPurify !== 'undefined') {
            return DOMPurify.sanitize(html, {
                ALLOWED_TAGS: ['strong', 'em', 'del', 's', 'code', 'a', 'mark', 'sup', 'sub', 'br', 'span'],
                ALLOWED_ATTR: ['href', 'title', 'class', 'data-math', 'contenteditable'],
                ALLOW_DATA_ATTR: true,
            });
        }
        return html;
    }
    return escapeExtendedAttr(text).replace(/\n/g, '<br>');
}

/**
 * 文書末尾に脚注セクション（.footnotes-section）を構築して追加する
 */
function appendFootnotesSection(root, definitions, refOrder, defOrder) {
    if (!root || !(definitions instanceof Map) || definitions.size === 0) return;

    // 参照順を優先し、未参照の定義も末尾に保持してラウンドトリップ欠落を防ぐ
    const finalOrder = [];
    const seen = new Set();
    (refOrder || []).forEach(id => {
        if (definitions.has(id) && !seen.has(id)) {
            seen.add(id);
            finalOrder.push(id);
        }
    });
    (defOrder || Array.from(definitions.keys())).forEach(id => {
        if (definitions.has(id) && !seen.has(id)) {
            seen.add(id);
            finalOrder.push(id);
        }
    });

    if (finalOrder.length === 0) return;

    const section = document.createElement('div');
    section.className = 'footnotes-section';
    section.setAttribute('data-footnotes', 'true');

    const hr = document.createElement('hr');
    hr.className = 'footnotes-sep';
    hr.setAttribute('contenteditable', 'false');
    section.appendChild(hr);

    const ol = document.createElement('ol');
    ol.className = 'footnotes-list';

    finalOrder.forEach((id) => {
        const rawText = definitions.get(id) || '';
        const safeId = toSafeDomId(id);

        const li = document.createElement('li');
        li.className = 'footnote-item';
        li.id = 'fn-' + safeId;
        li.setAttribute('data-footnote-id', id);

        const contentSpan = document.createElement('span');
        contentSpan.className = 'footnote-content';
        contentSpan.innerHTML = renderFootnoteContentHtml(rawText);

        const backref = document.createElement('a');
        backref.className = 'footnote-backref';
        backref.href = '#fnref-' + safeId;
        backref.setAttribute('data-footnote-backref', id);
        backref.setAttribute('contenteditable', 'false');
        backref.title = '本文へ戻る';
        backref.textContent = '↩';

        li.appendChild(contentSpan);
        li.appendChild(document.createTextNode(' '));
        li.appendChild(backref);
        ol.appendChild(li);
    });

    section.appendChild(ol);
    root.appendChild(section);
}

/**
 * 脚注参照リンク・戻るリンクのクリックジャンプとホバーツールチップを設定する
 */
function setupFootnoteInteractions(root) {
    const target = root || (typeof editor !== 'undefined' ? editor : null);
    if (!target) return;

    // 参照リンクにツールチップ（脚注本文プレビュー）とクリックジャンプを付与
    target.querySelectorAll('sup.footnote-ref').forEach(sup => {
        const id = sup.getAttribute('data-footnote-id');
        if (!id) return;
        const safeId = toSafeDomId(id);
        if (!sup.id) {
            sup.id = 'fnref-' + safeId;
        }
        const link = sup.querySelector('a.footnote-ref-link');
        if (!link) return;

        // 脚注本文をツールチップとして設定
        const fnItem = target.querySelector(`.footnote-item[data-footnote-id="${CSS.escape(id)}"]`);
        if (fnItem) {
            const contentEl = fnItem.querySelector('.footnote-content');
            const preview = (contentEl ? contentEl.textContent : fnItem.textContent || '').trim();
            if (preview) {
                link.title = preview.length > 120 ? preview.slice(0, 120) + '…' : preview;
            }
        }

        if (!link.__footnoteBound) {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const dest = target.querySelector(`.footnote-item[data-footnote-id="${CSS.escape(id)}"]`);
                if (dest) {
                    dest.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    dest.classList.add('footnote-highlight');
                    setTimeout(() => dest.classList.remove('footnote-highlight'), 1500);
                }
            });
            link.__footnoteBound = true;
        }
    });

    // 戻るリンク（↩）のクリックジャンプを設定
    target.querySelectorAll('a.footnote-backref').forEach(backref => {
        const li = backref.closest('.footnote-item');
        const id = backref.getAttribute('data-footnote-backref') || (li && li.getAttribute('data-footnote-id'));
        if (!id) return;

        if (!backref.__footnoteBound) {
            backref.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const dest = target.querySelector(`sup.footnote-ref[data-footnote-id="${CSS.escape(id)}"]`);
                if (dest) {
                    dest.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    dest.classList.add('footnote-highlight');
                    setTimeout(() => dest.classList.remove('footnote-highlight'), 1500);
                }
            });
            backref.__footnoteBound = true;
        }
    });
}

/**
 * 脚注セクション DOM を Markdown（[^id]: ...）文字列へシリアライズする
 */
function serializeFootnotesToMarkdown(sectionEl, tdService) {
    if (!sectionEl) return '';
    const items = sectionEl.querySelectorAll('.footnote-item[data-footnote-id]');
    if (!items.length) return '';

    const lines = [];
    items.forEach(item => {
        const id = item.getAttribute('data-footnote-id');
        if (!id) return;

        const contentClone = (item.querySelector('.footnote-content') || item).cloneNode(true);
        contentClone.querySelectorAll('.footnote-backref').forEach(el => el.remove());

        let mdText = '';
        if (tdService && typeof tdService.turndown === 'function') {
            mdText = tdService.turndown(contentClone.innerHTML).trim();
        } else {
            mdText = (contentClone.textContent || '').trim();
        }

        const splitLines = mdText.split('\n');
        if (splitLines.length <= 1) {
            lines.push(`[^${id}]: ${mdText}`);
        } else {
            const first = splitLines[0];
            const rest = splitLines.slice(1).map(l => (l.length > 0 ? '    ' + l : '')).join('\n');
            lines.push(`[^${id}]: ${first}\n${rest}`);
        }
    });

    return lines.join('\n');
}

// =====================================================
// 2. 略語（*[HTML]: ...）の抽出・DOM 適用・編集ブロック・復元
// =====================================================

/**
 * Markdown から略語定義（*[ABBR]: Title）をコードブロック保護下で抽出する
 * @param {string} md
 * @returns {{ body: string, abbreviations: Array<{ abbr: string, title: string }> }}
 */
function extractAbbreviations(md) {
    const abbreviations = [];
    if (typeof md !== 'string' || !md) {
        return { body: md || '', abbreviations };
    }

    const seen = new Map();
    const parseProtected = (text) => {
        const lines = text.split('\n');
        const outLines = [];

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineNoCr = line.endsWith('\r') ? line.slice(0, -1) : line;
            const match = lineNoCr.match(/^ {0,3}\*\[([^\]]+)\]:[ \t]*(.+)$/);
            if (match) {
                const abbr = match[1].trim();
                const title = match[2].trim();
                if (abbr) {
                    if (seen.has(abbr)) {
                        seen.get(abbr).title = title;
                    } else {
                        const entry = { abbr, title };
                        seen.set(abbr, entry);
                        abbreviations.push(entry);
                    }
                    continue;
                }
            }
            outLines.push(line);
        }

        return outLines.join('\n');
    };

    const body = typeof transformOutsideCodeBlocks === 'function'
        ? transformOutsideCodeBlocks(md, parseProtected)
        : parseProtected(md);

    return { body, abbreviations };
}

/**
 * DOM 内の本文テキストノードへ <abbr title="..."> を適用する
 */
function applyAbbreviationsToDom(root, abbreviations) {
    if (!root || !Array.isArray(abbreviations) || abbreviations.length === 0) return;

    // 長い略語から先にマッチさせる
    const sorted = abbreviations
        .filter(item => item && item.abbr)
        .slice()
        .sort((a, b) => b.abbr.length - a.abbr.length);

    if (sorted.length === 0) return;

    const titleMap = new Map();
    const patternParts = sorted.map(({ abbr, title }) => {
        titleMap.set(abbr, title);
        const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const startsAsciiWord = /^[A-Za-z0-9_]/.test(abbr);
        const endsAsciiWord = /[A-Za-z0-9_]$/.test(abbr);
        const left = startsAsciiWord ? '(?<![A-Za-z0-9_])' : '';
        const right = endsAsciiWord ? '(?![A-Za-z0-9_])' : '';
        return `${left}${escaped}${right}`;
    });

    const combinedRegex = new RegExp(`(${patternParts.join('|')})`, 'g');

    // 対象テキストノードを先に収集（走査中の DOM 変更を避ける）
    const textNodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let current;
    while ((current = walker.nextNode())) {
        if (!current.nodeValue || !current.nodeValue.trim()) continue;
        if (typeof isInsideProtectedBlock === 'function' && isInsideProtectedBlock(current, root)) continue;

        const parentEl = current.parentElement;
        if (!parentEl) continue;
        if (parentEl.closest('abbr, a, pre, code, .footnotes-section, .abbr-definitions-block, .frontmatter-block')) {
            continue;
        }
        textNodes.push(current);
    }

    textNodes.forEach(textNode => {
        const text = textNode.nodeValue;
        combinedRegex.lastIndex = 0;
        if (!combinedRegex.test(text)) return;

        combinedRegex.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let lastIndex = 0;
        let m;
        while ((m = combinedRegex.exec(text)) !== null) {
            if (m.index > lastIndex) {
                frag.appendChild(document.createTextNode(text.slice(lastIndex, m.index)));
            }
            const matchedAbbr = m[1];
            const abbrEl = document.createElement('abbr');
            abbrEl.textContent = matchedAbbr;
            abbrEl.title = titleMap.get(matchedAbbr) || '';
            abbrEl.setAttribute('data-abbr', matchedAbbr);
            frag.appendChild(abbrEl);
            lastIndex = m.index + matchedAbbr.length;
        }
        if (lastIndex < text.length) {
            frag.appendChild(document.createTextNode(text.slice(lastIndex)));
        }
        if (textNode.parentNode) {
            textNode.parentNode.replaceChild(frag, textNode);
        }
    });
}

function buildAbbrDefinitionsRaw(abbreviations) {
    return (abbreviations || [])
        .filter(item => item && item.abbr)
        .map(item => `*[${item.abbr}]: ${item.title}`)
        .join('\n');
}

function buildAbbrPreview(rawText) {
    const lines = String(rawText || '').split('\n').filter(l => l.trim().length > 0);
    if (lines.length === 0) return '空の略語定義';
    const first = lines[0].trim();
    const short = first.length > 42 ? first.slice(0, 42) + '…' : first;
    return `${short} (${lines.length}件)`;
}

/**
 * 略語定義を保持・編集する折りたたみブロックを生成
 */
function createAbbrDefinitionsElement(abbreviations, openByDefault = false) {
    const raw = Array.isArray(abbreviations) ? buildAbbrDefinitionsRaw(abbreviations) : String(abbreviations || '');
    const details = document.createElement('details');
    details.className = 'abbr-definitions-block';
    details.setAttribute('data-abbr-definitions', 'true');
    details.setAttribute('data-abbr-raw', raw);
    if (openByDefault) {
        details.setAttribute('open', '');
    }

    const summary = document.createElement('summary');
    summary.className = 'abbr-summary';
    summary.setAttribute('contenteditable', 'false');

    const badge = document.createElement('span');
    badge.className = 'abbr-badge';
    badge.textContent = 'ABBR';

    const label = document.createElement('span');
    label.className = 'abbr-label';
    label.textContent = '略語定義';

    const preview = document.createElement('span');
    preview.className = 'abbr-preview';
    preview.textContent = buildAbbrPreview(raw);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'abbr-delete-btn';
    delBtn.title = '略語定義を削除';
    delBtn.textContent = '×';

    summary.appendChild(badge);
    summary.appendChild(label);
    summary.appendChild(preview);
    summary.appendChild(delBtn);

    const wrap = document.createElement('div');
    wrap.className = 'abbr-editor-wrap';
    wrap.setAttribute('contenteditable', 'false');

    const textarea = document.createElement('textarea');
    textarea.className = 'abbr-textarea';
    textarea.setAttribute('spellcheck', 'false');
    textarea.setAttribute('placeholder', '*[HTML]: Hyper Text Markup Language');
    const lineCount = Math.max(2, Math.min(12, raw.split('\n').length + 1));
    textarea.setAttribute('rows', String(lineCount));
    textarea.value = raw;
    textarea.textContent = raw;

    wrap.appendChild(textarea);
    details.appendChild(summary);
    details.appendChild(wrap);

    bindAbbrDefinitionsEvents(details);
    return details;
}

function bindAbbrDefinitionsEvents(details) {
    if (!details) return;
    const textarea = details.querySelector('.abbr-textarea');
    const preview = details.querySelector('.abbr-preview');
    const delBtn = details.querySelector('.abbr-delete-btn');
    const rawAttr = details.getAttribute('data-abbr-raw');

    if (textarea) {
        if (typeof rawAttr === 'string' && textarea.value !== rawAttr) {
            textarea.value = rawAttr;
        }
        const updateHeight = () => {
            const lines = textarea.value.split('\n').length;
            textarea.rows = Math.max(2, Math.min(12, lines + 1));
        };
        updateHeight();

        if (!textarea.__abbrBound) {
            textarea.addEventListener('input', () => {
                details.setAttribute('data-abbr-raw', textarea.value);
                textarea.textContent = textarea.value;
                if (preview) {
                    preview.textContent = buildAbbrPreview(textarea.value);
                }
                updateHeight();
                if (typeof markModified === 'function') markModified();
            });
            textarea.__abbrBound = true;
        }
    }

    if (delBtn && !delBtn.__abbrBound) {
        delBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            details.remove();
            if (typeof markModified === 'function') markModified();
            if (typeof saveEditorState === 'function') saveEditorState();
        });
        delBtn.__abbrBound = true;
    }
}

function setupAbbrDefinitionsBlocks(root) {
    const target = root || (typeof editor !== 'undefined' ? editor : null);
    if (!target) return;
    target.querySelectorAll('details.abbr-definitions-block').forEach(details => {
        bindAbbrDefinitionsEvents(details);
    });
}

function serializeAbbrDefinitionsToMarkdown(details) {
    if (!details) return '';
    const textarea = details.querySelector('.abbr-textarea');
    const raw = textarea ? textarea.value : (details.getAttribute('data-abbr-raw') || '');
    const cleaned = String(raw)
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .join('\n');
    return cleaned;
}

// =====================================================
// 3. marked.js カスタム拡張登録（トークナイザレベル）
// =====================================================

/**
 * marked.js へ拡張構文トークナイザ（ハイライト・上付き・下付き・脚注参照・定義リスト）を登録。
 * 複数回呼ばれても 1 度だけ登録される。
 */
function configureMarkedExtendedSyntax() {
    if (markedExtendedSyntaxRegistered) return;
    if (typeof marked === 'undefined' || typeof marked.use !== 'function') return;

    // 1. 定義リスト（ブロック拡張）:
    //    用語
    //    : 定義1
    //    : 定義2
    const definitionListExtension = {
        name: 'definitionList',
        level: 'block',
        start(src) {
            // 次行（または1空行後）に ": " で始まる行がある箇所を探す
            const match = src.match(/(?:^|\n)[^\n]+\r?\n(?:\r?\n)?:[ \t]+/);
            if (!match) return undefined;
            return match.index + (match[0].startsWith('\n') ? 1 : 0);
        },
        tokenizer(src) {
            const lines = src.split('\n');
            if (lines.length < 2) return undefined;

            const isDisallowedTerm = (line) => {
                const t = line.trim();
                if (!t) return true;
                if (/^(?:#{1,6}\s|>|[-*+]\s|\d+\.\s|\||```|~~~|\*\[|\[\^)/.test(t)) return true;
                if (/^(?:[-*_]\s*){3,}$/.test(t)) return true;
                return false;
            };

            const stripCr = (s) => (s.endsWith('\r') ? s.slice(0, -1) : s);

            const items = [];
            let idx = 0;

            while (idx < lines.length) {
                const termLine = stripCr(lines[idx]);
                if (isDisallowedTerm(termLine)) break;

                // 次行または 1 空行後に ": " があるか確認
                let defStart = idx + 1;
                if (defStart < lines.length && stripCr(lines[defStart]).trim() === '') {
                    defStart++;
                }
                if (defStart >= lines.length || !/^:[ \t]+(.+)$/.test(stripCr(lines[defStart]))) {
                    break;
                }

                const definitions = [];
                let cur = defStart;
                while (cur < lines.length) {
                    const curLine = stripCr(lines[cur]);
                    const defMatch = curLine.match(/^:[ \t]+(.+)$/);
                    if (!defMatch) break;

                    const defParts = [defMatch[1].trim()];
                    cur++;

                    // インデントされた継続行を収集
                    while (cur < lines.length) {
                        const contLine = stripCr(lines[cur]);
                        if (/^(?: {2,}|\t)/.test(contLine) && !/^:[ \t]+/.test(contLine)) {
                            defParts.push(contLine.trim());
                            cur++;
                        } else {
                            break;
                        }
                    }

                    const defText = defParts.join('\n');
                    definitions.push({
                        text: defText,
                        tokens: this.lexer.inlineTokens(defText),
                    });
                }

                items.push({
                    term: termLine.trim(),
                    termTokens: this.lexer.inlineTokens(termLine.trim()),
                    definitions,
                });

                idx = cur;
                // 定義項目間の空行をスキップして次の用語があるか確認
                if (idx < lines.length && stripCr(lines[idx]).trim() === '') {
                    const nextNonEmpty = idx + 1;
                    if (nextNonEmpty < lines.length && !isDisallowedTerm(stripCr(lines[nextNonEmpty]))) {
                        let checkDef = nextNonEmpty + 1;
                        if (checkDef < lines.length && stripCr(lines[checkDef]).trim() === '') {
                            checkDef++;
                        }
                        if (checkDef < lines.length && /^:[ \t]+/.test(stripCr(lines[checkDef]))) {
                            idx = nextNonEmpty;
                            continue;
                        }
                    }
                    // 末尾の空行も含めて消費
                    idx++;
                    break;
                }
            }

            if (items.length === 0) return undefined;

            const raw = lines.slice(0, idx).join('\n') + (idx < lines.length ? '\n' : '');
            return {
                type: 'definitionList',
                raw,
                items,
            };
        },
        renderer(token) {
            const inner = token.items.map(item => {
                const dtHtml = `<dt>${this.parser.parseInline(item.termTokens)}</dt>`;
                const ddHtml = item.definitions
                    .map(def => `<dd>${this.parser.parseInline(def.tokens)}</dd>`)
                    .join('');
                return dtHtml + ddHtml;
            }).join('');
            return `<dl class="definition-list">${inner}</dl>\n`;
        },
    };

    // 2. 脚注参照（インライン拡張）: [^id]
    const footnoteRefExtension = {
        name: 'footnoteRef',
        level: 'inline',
        start(src) {
            const idx = src.indexOf('[^');
            return idx >= 0 ? idx : undefined;
        },
        tokenizer(src) {
            if (!activeFootnoteDefs) return undefined;
            const match = src.match(/^\[\^([^\]\s]+)\]/);
            if (!match) return undefined;
            const id = match[1];
            if (!activeFootnoteDefs.has(id)) return undefined;

            let num = activeFootnoteOrder.indexOf(id) + 1;
            if (num === 0) {
                activeFootnoteOrder.push(id);
                num = activeFootnoteOrder.length;
            }

            return {
                type: 'footnoteRef',
                raw: match[0],
                id,
                num,
            };
        },
        renderer(token) {
            const safeId = toSafeDomId(token.id);
            const escapedId = escapeExtendedAttr(token.id);
            return `<sup class="footnote-ref" id="fnref-${safeId}" data-footnote-id="${escapedId}"><a href="#fn-${safeId}" class="footnote-ref-link" contenteditable="false">[${token.num}]</a></sup>`;
        },
    };

    // 3. ハイライト（インライン拡張）: ==text==
    const highlightMarkExtension = {
        name: 'highlightMark',
        level: 'inline',
        start(src) {
            const idx = src.indexOf('==');
            return idx >= 0 ? idx : undefined;
        },
        tokenizer(src) {
            const match = src.match(/^==(?!=)([^\n]+?)==(?!=)/);
            if (!match) return undefined;
            if (!match[1].trim()) return undefined;
            return {
                type: 'highlightMark',
                raw: match[0],
                text: match[1],
                tokens: this.lexer.inlineTokens(match[1]),
            };
        },
        renderer(token) {
            return `<mark>${this.parser.parseInline(token.tokens)}</mark>`;
        },
    };

    // 4. 上付き文字（インライン拡張）: ^text^
    const superscriptExtension = {
        name: 'superscriptInline',
        level: 'inline',
        start(src) {
            const idx = src.indexOf('^');
            return idx >= 0 ? idx : undefined;
        },
        tokenizer(src) {
            const match = src.match(/^\^([^\s^\n](?:[^^\n]*?[^\s^\n])?)\^/);
            if (!match) return undefined;
            return {
                type: 'superscriptInline',
                raw: match[0],
                text: match[1],
                tokens: this.lexer.inlineTokens(match[1]),
            };
        },
        renderer(token) {
            return `<sup>${this.parser.parseInline(token.tokens)}</sup>`;
        },
    };

    // 5. 下付き文字（インライン拡張）: ~text~（~~取り消し線~~とは厳密分離）
    const subscriptExtension = {
        name: 'subscriptInline',
        level: 'inline',
        start(src) {
            // 単独の '~' のみを探す（'~~' はスキップ）
            for (let i = 0; i < src.length; i++) {
                if (src[i] === '~') {
                    const prevIsTilde = i > 0 && src[i - 1] === '~';
                    const nextIsTilde = i + 1 < src.length && src[i + 1] === '~';
                    if (!prevIsTilde && !nextIsTilde) {
                        return i;
                    }
                }
            }
            return undefined;
        },
        tokenizer(src) {
            if (src.startsWith('~~')) return undefined;
            const match = src.match(/^~(?!~)([^\s~\n](?:[^~\n]*?[^\s~\n])?)~(?!~)/);
            if (!match) return undefined;
            return {
                type: 'subscriptInline',
                raw: match[0],
                text: match[1],
                tokens: this.lexer.inlineTokens(match[1]),
            };
        },
        renderer(token) {
            return `<sub>${this.parser.parseInline(token.tokens)}</sub>`;
        },
    };

    marked.use({
        extensions: [
            definitionListExtension,
            footnoteRefExtension,
            highlightMarkExtension,
            superscriptExtension,
            subscriptExtension,
        ],
    });
    markedExtendedSyntaxRegistered = true;
}

// =====================================================
// 4. Turndown カスタムルール登録（HTML → Markdown 復元）
// =====================================================

function configureExtendedSyntaxTurndownRules(tdService) {
    if (!tdService || typeof tdService.addRule !== 'function') return;

    // 打ち消し線: <del> / <s> / <strike> は常に ~~text~~（2本チルダ）で出力し、
    // 下付き文字（~text~）と衝突しないよう GFM プラグインの 1 本チルダ出力を上書きする
    tdService.addRule('strikethroughDoubleTilde', {
        filter: ['del', 's', 'strike'],
        replacement: function(content) {
            if (!content) return '';
            return '~~' + content + '~~';
        },
    });

    // ハイライト: <mark> → ==text==
    tdService.addRule('highlightMark', {
        filter: 'mark',
        replacement: function(content) {
            if (!content) return '';
            return '==' + content + '==';
        },
    });

    // 脚注参照: <sup class="footnote-ref" data-footnote-id="1"> → [^1]
    tdService.addRule('footnoteRef', {
        filter: function(node) {
            return node.nodeName === 'SUP' &&
                node.classList &&
                node.classList.contains('footnote-ref') &&
                node.hasAttribute('data-footnote-id');
        },
        replacement: function(content, node) {
            const id = node.getAttribute('data-footnote-id');
            return id ? `[^${id}]` : '';
        },
    });

    // 上付き文字: <sup>（脚注参照を除く）→ ^text^
    tdService.addRule('superscript', {
        filter: function(node) {
            if (node.nodeName !== 'SUP') return false;
            if (node.classList && node.classList.contains('footnote-ref')) return false;
            return true;
        },
        replacement: function(content) {
            if (!content) return '';
            return '^' + content + '^';
        },
    });

    // 下付き文字: <sub> → ~text~
    tdService.addRule('subscript', {
        filter: 'sub',
        replacement: function(content) {
            if (!content) return '';
            return '~' + content + '~';
        },
    });

    // 定義リスト: <dl> / <dt> / <dd> → 用語\n: 定義
    tdService.addRule('definitionList', {
        filter: 'dl',
        replacement: function(content) {
            return '\n\n' + content.trim() + '\n\n';
        },
    });

    tdService.addRule('definitionTerm', {
        filter: 'dt',
        replacement: function(content, node) {
            const prefix = node.previousElementSibling && node.previousElementSibling.nodeName === 'DD'
                ? '\n'
                : '';
            return prefix + content.trim() + '\n';
        },
    });

    tdService.addRule('definitionDesc', {
        filter: 'dd',
        replacement: function(content) {
            const cleaned = content.trim();
            if (!cleaned) return '';
            const indented = cleaned
                .split('\n')
                .map((line, i) => (i === 0 ? ': ' + line : '    ' + line))
                .join('\n');
            return indented + '\n';
        },
    });

    // 略語: <abbr> → 元のテキストに戻す（定義は末尾メタブロックから出力）
    tdService.addRule('abbreviation', {
        filter: 'abbr',
        replacement: function(content) {
            return content;
        },
    });

    // 略語定義ブロック・脚注セクションは getMarkdown() 側で直接シリアライズするため Turndown からは除外
    tdService.addRule('abbrDefinitionsBlock', {
        filter: function(node) {
            return node.nodeName === 'DETAILS' &&
                node.classList &&
                node.classList.contains('abbr-definitions-block');
        },
        replacement: function() {
            return '';
        },
    });

    tdService.addRule('footnotesSection', {
        filter: function(node) {
            return node.classList && node.classList.contains('footnotes-section');
        },
        replacement: function() {
            return '';
        },
    });
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.configureMarkedExtendedSyntax = configureMarkedExtendedSyntax;
    window.configureExtendedSyntaxTurndownRules = configureExtendedSyntaxTurndownRules;
    window.extractFootnotes = extractFootnotes;
    window.setActiveFootnoteContext = setActiveFootnoteContext;
    window.getActiveFootnoteOrder = getActiveFootnoteOrder;
    window.clearActiveFootnoteContext = clearActiveFootnoteContext;
    window.appendFootnotesSection = appendFootnotesSection;
    window.setupFootnoteInteractions = setupFootnoteInteractions;
    window.serializeFootnotesToMarkdown = serializeFootnotesToMarkdown;
    window.extractAbbreviations = extractAbbreviations;
    window.applyAbbreviationsToDom = applyAbbreviationsToDom;
    window.createAbbrDefinitionsElement = createAbbrDefinitionsElement;
    window.setupAbbrDefinitionsBlocks = setupAbbrDefinitionsBlocks;
    window.serializeAbbrDefinitionsToMarkdown = serializeAbbrDefinitionsToMarkdown;
}
