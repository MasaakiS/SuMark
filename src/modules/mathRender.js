/**
 * mathRender.js - KaTeX Math Rendering & marked.js Math Extension
 *
 * - configureMarkedMathExtension(): marked v15 のカスタム拡張として
 *   ブロック数式（$$...$$）およびインライン数式（$...$）を構文解析段階で処理する。
 *   これによりコードブロック・インラインコード・エスケープ（\$）は marked 自身が
 *   自動的に除外するため、PowerShell 変数等の誤変換が構造的に発生しない。
 * - renderMathBlocks(): DOM 上の .math-display[data-math] / .math-inline[data-math]
 *   要素を KaTeX で描画する（DOMPurify 通過後・タブ復元後の再描画にも対応）。
 *
 * グローバル依存: editor (DOM), katex (KaTeX library), marked (marked.js), DOMPurify
 */

let markedMathExtensionRegistered = false;

/**
 * data-math 属性値用に HTML 特殊文字および改行をエスケープする
 * @param {string} value
 * @returns {string}
 */
function escapeMathAttribute(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\r?\n/g, '&#10;');
}

/**
 * marked.js に数式トークナイザ拡張（ブロック数式・インライン数式）を登録する。
 * 複数回呼ばれても 1 度だけ登録される。
 */
function configureMarkedMathExtension() {
    if (markedMathExtensionRegistered) return;
    if (typeof marked === 'undefined' || typeof marked.use !== 'function') return;

    const mathBlockExtension = {
        name: 'mathBlock',
        level: 'block',
        start(src) {
            const match = src.match(/(?:^|\n)\$\$?/);
            if (!match) return undefined;
            return match.index + (match[0].startsWith('\n') ? 1 : 0);
        },
        tokenizer(src) {
            // 標準ブロック数式: $$...$$（単一行・複数行）
            const displayMatch = src.match(/^\$\$([\s\S]+?)\$\$[ \t]*(?:\r?\n|$)/);
            if (displayMatch) {
                return {
                    type: 'mathBlock',
                    raw: displayMatch[0],
                    text: displayMatch[1],
                };
            }

            // レガシー互換: 単独行 "$" で始まり単独行 "$$" で終わるブロック数式
            const legacyMatch = src.match(/^\$[ \t]*\r?\n([\s\S]+?)\r?\n\$\$[ \t]*(?:\r?\n|$)/);
            if (legacyMatch) {
                return {
                    type: 'mathBlock',
                    raw: legacyMatch[0],
                    text: legacyMatch[1],
                };
            }

            return undefined;
        },
        renderer(token) {
            const escaped = escapeMathAttribute(token.text);
            return `<div class="math-display" data-math="${escaped}" contenteditable="false"></div>\n`;
        },
    };

    const mathInlineExtension = {
        name: 'mathInline',
        level: 'inline',
        start(src) {
            const idx = src.indexOf('$');
            return idx >= 0 ? idx : undefined;
        },
        tokenizer(src) {
            // 段落内に埋め込まれた $$...$$ 表示数式
            const inlineDisplayMatch = src.match(/^\$\$([^$\n]+?)\$\$/);
            if (inlineDisplayMatch) {
                return {
                    type: 'mathInline',
                    raw: inlineDisplayMatch[0],
                    text: inlineDisplayMatch[1],
                    displayMode: true,
                };
            }

            // 標準インライン数式: $...$（$$ や改行またぎは除外、\$ エスケープを許容）
            const inlineMatch = src.match(/^\$(?!\$)((?:\\\$|[^$\n])+?)\$(?!\$)/);
            if (inlineMatch) {
                return {
                    type: 'mathInline',
                    raw: inlineMatch[0],
                    text: inlineMatch[1],
                    displayMode: false,
                };
            }

            return undefined;
        },
        renderer(token) {
            const escaped = escapeMathAttribute(token.text);
            if (token.displayMode) {
                return `<div class="math-display" data-math="${escaped}" contenteditable="false"></div>`;
            }
            return `<span class="math-inline" data-math="${escaped}" contenteditable="false"></span>`;
        },
    };

    marked.use({ extensions: [mathBlockExtension, mathInlineExtension] });
    markedMathExtensionRegistered = true;
}

// ========== KaTeX Math Rendering ==========
function renderKatexToString(math, options) {
    if (typeof DOMPurify === 'undefined') {
        throw new Error('DOMPurify is required to sanitize KaTeX output.');
    }

    const html = katex.renderToString(math, { ...options, trust: false });
    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true },
    });
}

/**
 * エディタ内の数式コンテナ（.math-display[data-math], .math-inline[data-math]）を
 * KaTeX で描画する。テキストノードの正規表現スキャンは行わない。
 * @param {HTMLElement} [root]
 */
function renderMathBlocks(root) {
    const target = root || (typeof editor !== 'undefined' ? editor : null);
    if (!target) {
        return;
    }

    const mathElements = target.querySelectorAll('.math-display[data-math], .math-inline[data-math]');
    mathElements.forEach(el => {
        // 防御チェック: コードブロック / インラインコード内は絶対に数式描画しない
        if (el.closest('pre, code')) {
            return;
        }

        const math = el.getAttribute('data-math');
        if (math === null) {
            return;
        }

        const isDisplay = el.classList.contains('math-display');
        el.setAttribute('contenteditable', 'false');

        if (typeof katex === 'undefined') {
            el.textContent = isDisplay ? ('$$' + math + '$$') : ('$' + math + '$');
            return;
        }

        try {
            el.innerHTML = renderKatexToString(math, { displayMode: isDisplay, throwOnError: false });
        } catch (err) {
            console.error('[Math] KaTeX render error:', err);
            el.textContent = isDisplay ? ('$$' + math + '$$') : ('$' + math + '$');
        }
    });
}
