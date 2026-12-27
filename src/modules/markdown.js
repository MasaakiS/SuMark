// =====================================================
// SuMark - Markdown変換モジュール
// =====================================================
// Markdown ↔ HTML 双方向変換ロジック
// - configureTurndown(): HTML→Markdown 変換設定 (Turndown + GFM + カスタムルール)
// - getMarkdown(): エディタHTML → Markdown
// - setMarkdown(): Markdown → エディタHTML
// - preprocessNotionMarkdown(): Notion形式テーブル前処理
//
// 依存: editor (main.js)
//       TurndownService, TurndownPluginGfm, marked, DOMPurify, hljs (vendor)
//       resetGlobalState (main.js)
//       renderMermaidBlocks (mermaidManager.js), renderMathBlocks (mathRender.js)
//       reconstructTocContainers, restoreTocHeadingIds, setupTocDeleteButtons (tocManager.js)
//       updateAllLineNumbers (codeHighlight.js), restoreCodeWrapStates (toolbarActions.js)
//       setupToggleBlocks (toggleBlock.js), setupImageErrorHandling (imageManager.js)

// Turndownインスタンス
let turndownService;

// DOMPurify設定: ローカル表示用にTauriの asset:// およびフォールバック用 blob: プロトコルを許可
const DOMPURIFY_URI_REGEXP = /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|asset|blob):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;

// ========== Turndown設定 ==========
function configureTurndown() {
    if (typeof TurndownService === 'undefined') {
        console.error('[ERROR] Turndown not loaded - TurndownService is undefined');
        return;
    }

    turndownService = new TurndownService({
        headingStyle: 'atx',
        hr: '---',
        bulletListMarker: '-',
        codeBlockStyle: 'fenced',
        fence: '```',
        emDelimiter: '*',
        strongDelimiter: '**',
        // 末尾スペース（  ）ではなくバックスラッシュ改行を使う
        // 末尾スペースは保存/再読込で消えやすく不安定
        br: '',
    });

    // GFMプラグイン（表、打消し線、タスクリスト）を先に読み込む
    const gfmPlugin = (typeof TurndownPluginGfm !== 'undefined') ? TurndownPluginGfm :
                       (typeof turndownPluginGfm !== 'undefined') ? turndownPluginGfm : null;
    if (gfmPlugin && gfmPlugin.gfm) {
        turndownService.use(gfmPlugin.gfm);
        console.log('Turndown GFM plugin loaded');
    }

    // カスタムルール: bare URL autolink をラウンドトリップ保持する
    // marked の GFM モードが https://... や www.xxx を <a href="...">...</a> に変換するが、
    // Turndown のデフォルト links ルールは [url](url) 形式で出力するため保存時に形式が変化してしまう。
    // このルールで元の bare URL テキストとして保存し、形式変化を防ぐ。
    // 判定条件:
    //   - https?:// bare URL → getAttribute('href') === textContent
    //   - www. bare URL     → marked が "http://" を付加するため href === "http://" + textContent
    // 明示リンク [text](url)（text ≠ url）はこの条件に一致せず、従来どおり保存される。
    turndownService.addRule('bareUrlLink', {
        filter: function(node) {
            if (node.nodeName !== 'A') return false;
            const href = node.getAttribute('href');
            const text = node.textContent.trim();
            if (!href || !text) return false;
            // https?:// bare URL
            if (href === text) return true;
            // www. bare URL（marked が "http://" を付加）
            if (text.startsWith('www.') && href === 'http://' + text) return true;
            return false;
        },
        replacement: function(content, node) {
            return node.textContent.trim();
        }
    });

    // カスタムルール: タスクリスト内の <input type="checkbox"> 単体は空文字にする
    // （GFMプラグインが [ ] / [x] を本文へ混入させるのを防ぎ、親 LI ルール側で一元出力する）
    turndownService.addRule('taskListCheckboxInput', {
        filter: function(node) {
            return node.nodeName === 'INPUT' &&
                   (node.getAttribute('type') || '').toLowerCase() === 'checkbox' &&
                   !!node.closest('li');
        },
        replacement: function() {
            return '';
        }
    });

    // カスタムルール: チェックボックス付きタスクリスト項目
    // Turndown 標準の listItem と同じ再帰インデント方式（親 LI が子の 2 行目以降を +4 字下げ）に統一し、
    // Loose List（<li><p><input>...</p></li>）や通常リストとの混在ネストでの二重インデント・コードブロック化を防ぐ。
    turndownService.addRule('taskListCheckbox', {
        filter: function(node) {
            if (node.nodeName !== 'LI') return false;
            return !!(
                node.querySelector(':scope > input[type="checkbox"]') ||
                node.querySelector(':scope > p:first-child > input[type="checkbox"]')
            );
        },
        replacement: function(content, node) {
            const cb = node.querySelector(':scope > input[type="checkbox"]') ||
                       node.querySelector(':scope > p:first-child > input[type="checkbox"]');
            // property と attribute の両方を確認
            const checked = !!(cb && (cb.checked || cb.hasAttribute('checked')));
            const prefix = checked ? '- [x] ' : '- [ ] ';

            // キャレット配置用の ZWSP を除去し、前後の余分な空行を整理
            const cleaned = content.replace(/\u200B/g, '').replace(/^\n+/, '').replace(/\n+$/, '');

            // 先頭が改行だった場合（例: 親タスクの本文が空で子リストのみある場合）も判定できるよう元の先頭を確認
            const rawNoZwsp = content.replace(/\u200B/g, '');
            const startsWithNewline = /^\s*\n/.test(rawNoZwsp) && rawNoZwsp.slice(0, rawNoZwsp.indexOf('\n')).trim() === '';

            let head = '';
            let rest = '';
            if (startsWithNewline) {
                head = '\u200B';
                rest = cleaned;
            } else {
                const firstNl = cleaned.indexOf('\n');
                if (firstNl === -1) {
                    head = cleaned.trim() || '\u200B';
                } else {
                    head = cleaned.slice(0, firstNl).trim() || '\u200B';
                    rest = cleaned.slice(firstNl + 1).replace(/^\n+/, '');
                }
            }

            let body = head;
            if (rest) {
                const indentedRest = rest
                    .split('\n')
                    .map(line => (line.length > 0 ? '    ' + line : ''))
                    .join('\n');
                body += '\n' + indentedRest;
            }

            return prefix + body + (node.nextElementSibling ? '\n' : '');
        }
    });

    // カスタムルール: <pre><code>...</code></pre> を常にフェンスコードへ変換
    turndownService.addRule('fencedCodeBlock', {
        filter: function(node) {
            return node.nodeName === 'PRE';
        },
        replacement: function(content, node) {
            const codeEl = node.querySelector('code');
            const codeText = codeEl ? codeEl.textContent : node.textContent || '';
            let lang = '';
            if (codeEl && codeEl.className) {
                const match = codeEl.className.match(/language-([\w-]+)/);
                if (match) lang = match[1];
            }
            const fence = turndownService.options.fence || '```';
            return '\n' + fence + (lang ? lang : '') + '\n' + codeText.replace(/\n$/, '') + '\n' + fence + '\n';
        }
    });

    // コードブロック内の <br> を保持
    turndownService.addRule('codeBlockBr', {
        filter: function(node) {
            return node.nodeName === 'BR' &&
                   node.parentNode &&
                   (node.parentNode.nodeName === 'CODE' || node.parentNode.nodeName === 'PRE');
        },
        replacement: function() {
            return '\n';
        }
    });

    // テーブルセル内の <br> はHTMLとして保持（Markdown表は改行をネイティブサポートしない）
    // ただし、セル末尾にある単独のプレースホルダ <br>（後ろに実質的な内容がなく、見た目上改行にならないもの）は除外する
    turndownService.addRule('tableCellBr', {
        filter: function(node) {
            if (node.nodeName !== 'BR') return false;
            // テーブルセル内か確認
            let parent = node.parentNode;
            while (parent) {
                if (parent.nodeName === 'TD' || parent.nodeName === 'TH') {
                    return true;
                }
                if (parent.nodeName === 'TABLE') {
                    return false; // tableに到達したがセル内ではない
                }
                parent = parent.parentNode;
            }
            return false;
        },
        replacement: function(content, node) {
            // セル内の現在位置より後ろに実質的なテキスト・要素があるか確認
            // 末尾の単独 <br> は HTML 上で空行として描画されず、contenteditable が自動挿入することがあるため除去
            let cur = node;
            while (cur && cur.nodeName !== 'TD' && cur.nodeName !== 'TH') {
                let sib = cur.nextSibling;
                while (sib) {
                    if (sib.nodeType === 3) {
                        if (sib.textContent.replace(/[\s\u200B\u00A0]/g, '') !== '') {
                            return '<br>';
                        }
                    } else if (sib.nodeType === 1) {
                        return '<br>';
                    }
                    sib = sib.nextSibling;
                }
                cur = cur.parentNode;
            }
            return '';
        }
    });

    // Turndown出力からコピーボタン類を除去
    turndownService.addRule('codeCopyBtn', {
        filter: function(node) {
            return node.classList && (
                node.classList.contains('code-copy-btn') ||
                node.classList.contains('code-copy-container') ||
                node.classList.contains('code-wrap-btn') ||
                node.classList.contains('code-lang-select') ||
                node.classList.contains('image-copy-btn') ||
                node.classList.contains('code-block-toolbar')
            );
        },
        replacement: function() {
            return '';
        }
    });

    // Turndown出力から行番号ガターを除去
    turndownService.addRule('lineNumbersGutter', {
        filter: function(node) {
            return node.classList && node.classList.contains('line-numbers-gutter');
        },
        replacement: function() {
            return '';
        }
    });

    // KaTeX インライン数式
    turndownService.addRule('mathInline', {
        filter: function(node) {
            return node.classList && node.classList.contains('math-inline');
        },
        replacement: function(content, node) {
            // data属性またはテキスト内容から元の数式を抽出
            const mathText = node.getAttribute('data-math') || node.textContent.trim();
            return '$' + mathText + '$';
        }
    });

    // KaTeX ブロック数式
    turndownService.addRule('mathDisplay', {
        filter: function(node) {
            return node.classList && node.classList.contains('math-display');
        },
        replacement: function(content, node) {
            const mathText = node.getAttribute('data-math') || node.textContent.trim();
            return '\n$$' + mathText + '$$\n';
        }
    });

    // Mermaidブロック: 描画済みSVGをフェンスコードへ戻す
    turndownService.addRule('mermaidBlock', {
        filter: function(node) {
            return node.classList && node.classList.contains('mermaid-container');
        },
        replacement: function(content, node) {
            const codeEl = node.querySelector('code.language-mermaid');
            const source = node.getAttribute('data-mermaid-source') || (codeEl ? codeEl.textContent.trim() : '');
            return '\n```mermaid\n' + source + '\n```\n';
        }
    });

    // Mermaid diagram only mode: 図形のみ表示モード
    turndownService.addRule('mermaidDiagramOnly', {
        filter: function(node) {
            return node.classList && node.classList.contains('mermaid-diagram-only');
        },
        replacement: function(content, node) {
            const codeEl = node.querySelector('code.language-mermaid');
            const source = node.getAttribute('data-mermaid-source') || (codeEl ? codeEl.textContent.trim() : '');
            // 標準的なMarkdown形式で保存
            return '\n```mermaid\n' + source + '\n```\n';
        }
    });

    // Mermaid code and diagram mode: コード＋図形表示モード
    turndownService.addRule('mermaidCodeAndDiagram', {
        filter: function(node) {
            return node.classList && node.classList.contains('mermaid-code-and-diagram');
        },
        replacement: function(content, node) {
            const codeEl = node.querySelector('code.language-mermaid');
            const source = node.getAttribute('data-mermaid-source') || (codeEl ? codeEl.textContent.trim() : '');
            // 標準的なMarkdown形式で保存
            return '\n```mermaid\n' + source + '\n```\n';
        }
    });

    // サイズ指定画像: HTML出力時に width と元パス（data-orig-src）を保持
    turndownService.addRule('imageWithSize', {
        filter: function(node) {
            return node.tagName === 'IMG' && (node.style.width || node.getAttribute('width'));
        },
        replacement: function(content, node) {
            const alt = node.getAttribute('alt') || '';
            const src = node.getAttribute('data-orig-src') || node.getAttribute('src') || '';
            const width = parseInt(node.style.width || node.getAttribute('width'), 10);
            const title = node.getAttribute('data-path-recovered') === '1'
                ? (node.getAttribute('data-recovered-orig-title') || '')
                : (node.getAttribute('title') || '');
            const titleAttr = title ? ' title="' + title.replace(/"/g, '&quot;') + '"' : '';
            if (width > 0) {
                return '<img src="' + src + '" alt="' + alt + '"' + titleAttr + ' width="' + width + '">';
            }
            return '![' + alt + '](' + src + ')';
        }
    });

    // 通常画像: data-orig-src があれば元の Markdown 記述をそのまま保持して出力
    turndownService.addRule('imageWithOrigSrc', {
        filter: function(node) {
            return node.tagName === 'IMG' && !node.style.width && !node.getAttribute('width') && node.hasAttribute('data-orig-src');
        },
        replacement: function(content, node) {
            const alt = (node.getAttribute('alt') || '').replace(/([\[\]])/g, '\\$1');
            const origSrc = node.getAttribute('data-orig-src') || '';
            const title = node.getAttribute('data-path-recovered') === '1'
                ? (node.getAttribute('data-recovered-orig-title') || '')
                : (node.getAttribute('title') || '');
            const formattedSrc = /\s/.test(origSrc) && !(origSrc.startsWith('<') && origSrc.endsWith('>'))
                ? '<' + origSrc + '>'
                : origSrc;
            const titlePart = title ? ' "' + title.replace(/"/g, '\\"') + '"' : '';
            return '![' + alt + '](' + formattedSrc + titlePart + ')';
        }
    });

    // 画像エラー表示コンテナ: 元の Markdown / HTML 画像記法へ忠実に戻す
    turndownService.addRule('imageErrorContainer', {
        filter: function(node) {
            return node.classList && node.classList.contains('img-error-container');
        },
        replacement: function(content, node) {
            const hasOrigSrc = node.hasAttribute('data-orig-src');
            let src = hasOrigSrc ? (node.getAttribute('data-orig-src') || '') : '';
            let alt = node.hasAttribute('data-orig-alt') ? (node.getAttribute('data-orig-alt') || '') : '';
            const title = node.getAttribute('data-orig-title') || '';
            const width = node.getAttribute('data-orig-width') || '';

            if (!hasOrigSrc) {
                const altTextEl = node.querySelector('.img-error-text');
                const srcTextEl = node.querySelector('.img-error-src');
                alt = altTextEl ? altTextEl.textContent : '画像を読み込めません';
                if (srcTextEl) {
                    const srcMatch = srcTextEl.textContent.match(/\(画像パス: (.+)\)/);
                    if (srcMatch) src = srcMatch[1];
                }
            }

            if (width && parseInt(width, 10) > 0) {
                const titleAttr = title ? ' title="' + title.replace(/"/g, '&quot;') + '"' : '';
                return '<img src="' + src + '" alt="' + alt + '"' + titleAttr + ' width="' + parseInt(width, 10) + '">';
            }
            const formattedSrc = /\s/.test(src) && !(src.startsWith('<') && src.endsWith('>'))
                ? '<' + src + '>'
                : src;
            const titlePart = title ? ' "' + title.replace(/"/g, '\\"') + '"' : '';
            return '![' + alt + '](' + formattedSrc + titlePart + ')';
        }
    });

    // GitHub 風コールアウト / アラート（blockquote[data-callout]）
    turndownService.addRule('calloutBlock', {
        filter: function(node) {
            return node.nodeName === 'BLOCKQUOTE' && node.hasAttribute && node.hasAttribute('data-callout');
        },
        replacement: function(content, node) {
            if (typeof serializeCalloutToMarkdown === 'function') {
                return serializeCalloutToMarkdown(node, turndownService);
            }
            return content;
        }
    });

    // YAML Frontmatter ブロック（detailsBlock より先に判定）
    turndownService.addRule('frontmatterBlock', {
        filter: function(node) {
            return node.nodeName === 'DETAILS' && node.classList && node.classList.contains('frontmatter-block');
        },
        replacement: function(content, node) {
            if (typeof serializeFrontmatterToMarkdown === 'function') {
                return serializeFrontmatterToMarkdown(node);
            }
            return '';
        }
    });

    // トグル（details/summary）ブロック: HTMLとして保持
    turndownService.addRule('detailsBlock', {
        filter: function(node) {
            return node.nodeName === 'DETAILS' && !(node.classList && (
                node.classList.contains('frontmatter-block') ||
                node.classList.contains('abbr-definitions-block')
            ));
        },
        replacement: function(content, node) {
            const summary = node.querySelector(':scope > summary');
            // 削除ボタンを除外したsummaryテキストを取得
            let summaryText = 'トグル';
            if (summary) {
                const clone = summary.cloneNode(true);
                const deleteBtn = clone.querySelector('.toggle-delete-btn');
                if (deleteBtn) deleteBtn.remove();
                summaryText = clone.textContent.trim() || 'トグル';
            }
            // toggle-content div もしくは summary 以降の内容を取得
            const contentDiv = node.querySelector(':scope > .toggle-content');
            let innerMd = '';
            if (contentDiv) {
                innerMd = turndownService.turndown(contentDiv.innerHTML).trim();
            } else {
                // フォールバック: summary 以外の子ノードを収集
                const tempDiv = document.createElement('div');
                Array.from(node.childNodes).forEach(child => {
                    if (child !== summary) tempDiv.appendChild(child.cloneNode(true));
                });
                innerMd = turndownService.turndown(tempDiv.innerHTML).trim();
            }
            if (!innerMd) innerMd = '内容を入力...';
            return '\n<details>\n<summary>' + summaryText + '</summary>\n\n' + innerMd + '\n\n</details>\n';
        }
    });

    // turndown時は toggle-content ラッパーを除去（detailsBlockルールで処理済み）
    turndownService.addRule('toggleContentDiv', {
        filter: function(node) {
            return node.classList && node.classList.contains('toggle-content');
        },
        replacement: function(content) {
            return content;
        }
    });

    // TOCコンテナ: Markdownの目次へ変換
    turndownService.addRule('tocContainer', {
        filter: function(node) {
            return node.classList && node.classList.contains('toc-container');
        },
        replacement: function(content, node) {
            const items = node.querySelectorAll('li');
            let md = '\n**📑 目次**\n\n';
            items.forEach(li => {
                const marginLeft = parseInt(li.style.marginLeft || '0');
                const indent = '  '.repeat(Math.floor(marginLeft / 20));
                const link = li.querySelector('a.toc-link');
                if (link) {
                    const href = link.getAttribute('href') || '';
                    const text = link.textContent.trim();
                    md += indent + '- [' + text + '](' + href + ')\n';
                } else {
                    md += indent + '- ' + li.textContent.trim() + '\n';
                }
            });
            return md + '\n';
        }
    });

    // 拡張 Markdown 構文（ハイライト・上付き・下付き・脚注・定義リスト・略語）の Turndown ルールを登録
    if (typeof configureExtendedSyntaxTurndownRules === 'function') {
        configureExtendedSyntaxTurndownRules(turndownService);
    }

    console.log('Turndown configured');
}

/**
 * テーブル区切り行のアライン記法を正規化する
 * marked は最低3本のハイフンを期待するため、短い区切り（例: --:）を ---: に補正する
 * @param {string} md
 * @returns {string}
 */
function normalizeTableAlignmentDelimiters(md) {
    const lines = md.split('\n');
    const out = [];

    for (const line of lines) {
        const trimmed = line.trim();
        const isSeparator = /^\|(?:\s*:?-+:?\s*\|)+\s*$/.test(trimmed);
        if (!isSeparator) {
            out.push(line);
            continue;
        }

        const cells = trimmed
            .replace(/^\|\s*/, '')
            .replace(/\s*\|$/, '')
            .split('|')
            .map(c => c.trim());

        const normalized = cells.map(cell => {
            const left = cell.startsWith(':');
            const right = cell.endsWith(':');
            const core = cell.replace(/^:/, '').replace(/:$/, '').replace(/-/g, '');
            // coreは使わないが、想定外文字が混じった場合も最小安全形へ寄せる
            const dashes = '---';
            return (left ? ':' : '') + dashes + (right ? ':' : '');
        });

        out.push('| ' + normalized.join(' | ') + ' |');
    }

    return out.join('\n');
}

// ========== Markdown変換 ==========
function getMarkdown() {
    if (typeof isSourceModeActive === 'function' && isSourceModeActive() && typeof getSourceEditorValue === 'function') {
        return getSourceEditorValue();
    }

    const editorEl = editor || document.getElementById('editor');
    if (!editorEl) {
        console.error('[getMarkdown] editor element not found');
        return '';
    }
    if (!editor) {
        editor = editorEl;
    }

    if (!turndownService) {
        console.error('Turndown not available');
        return editorEl.textContent || '';
    }

    // 変換用にエディタ内容をクローン
    const clone = editorEl.cloneNode(true);

    // Frontmatter ブロックは Turndown の空白正規化を受けないよう、先頭で直接シリアライズして分離する
    let frontmatterPrefix = '';
    const originalFmBlocks = editorEl.querySelectorAll('details.frontmatter-block');
    const clonedFmBlocks = clone.querySelectorAll('details.frontmatter-block');
    if (originalFmBlocks.length > 0 && typeof serializeFrontmatterToMarkdown === 'function') {
        frontmatterPrefix = serializeFrontmatterToMarkdown(originalFmBlocks[0]);
    }
    clonedFmBlocks.forEach(el => el.remove());

    // 脚注セクションと略語定義ブロックも末尾へ安全にシリアライズするため分離する
    let footnotesSuffix = '';
    const clonedFootnoteSections = clone.querySelectorAll('.footnotes-section');
    if (clonedFootnoteSections.length > 0 && typeof serializeFootnotesToMarkdown === 'function') {
        const parts = [];
        clonedFootnoteSections.forEach(sec => {
            const serialized = serializeFootnotesToMarkdown(sec, turndownService);
            if (serialized) parts.push(serialized);
        });
        footnotesSuffix = parts.join('\n');
    }
    clonedFootnoteSections.forEach(el => el.remove());

    let abbrSuffix = '';
    const originalAbbrBlocks = editorEl.querySelectorAll('details.abbr-definitions-block');
    const clonedAbbrBlocks = clone.querySelectorAll('details.abbr-definitions-block');
    if (originalAbbrBlocks.length > 0 && typeof serializeAbbrDefinitionsToMarkdown === 'function') {
        const parts = [];
        originalAbbrBlocks.forEach(block => {
            const serialized = serializeAbbrDefinitionsToMarkdown(block);
            if (serialized) parts.push(serialized);
        });
        abbrSuffix = parts.join('\n');
    }
    clonedAbbrBlocks.forEach(el => el.remove());

    // チェックボックスの checked プロパティを checked 属性へ同期
    // innerHTML シリアライズ時は属性のみ保持され、プロパティは保持されない
    const originalCheckboxes = editorEl.querySelectorAll('input[type="checkbox"]');
    const clonedCheckboxes = clone.querySelectorAll('input[type="checkbox"]');
    originalCheckboxes.forEach((original, i) => {
        const cloned = clonedCheckboxes[i];
        if (cloned) {
            if (original.checked) {
                cloned.setAttribute('checked', '');
            } else {
                cloned.removeAttribute('checked');
            }
        }
    });

    // シリアライズ前にもタスクリスト DOM を正規形へ統一（Loose List の <p> 包み等を解消）
    normalizeTaskListDom(clone);

    // contenteditable の空段落プレースホルダを除去
    // ブラウザは空ブロックにキャレット用 <br> を入れるため、
    // これがバックスラッシュ改行（\）としてシリアライズされないようにする。
    clone.querySelectorAll('p').forEach(p => {
        if (p.childNodes.length === 1 && p.firstChild.nodeName === 'BR') {
            p.removeChild(p.firstChild);
        }
    });

    let md = turndownService.turndown(clone.innerHTML);
    md = transformOutsideCodeBlocks(md, normalizeTableAlignmentDelimiters);

    if (footnotesSuffix) {
        md = md ? md.replace(/\n+$/, '') + '\n\n' + footnotesSuffix : footnotesSuffix;
    }

    if (abbrSuffix) {
        md = md ? md.replace(/\n+$/, '') + '\n\n' + abbrSuffix : abbrSuffix;
    }

    if (frontmatterPrefix) {
        md = md ? frontmatterPrefix + md : frontmatterPrefix.replace(/\n\n$/, '\n');
    }

    return md;
}

// ========== Notion Markdown 前処理 ==========
/**
 * Notion エクスポート形式の Markdown を正規化する。
 *
 * Notion はテーブルセルの複数行コンテンツをリテラル改行で出力するため、
 * 標準の GFM パーサー（marked.js）では正しく解析できない。
 * このプリプロセッサは:
 *   1. テーブル内の複数行セルを <br> で結合して単一行の GFM テーブルに変換
 *   2. セル途中の | を次のセルの開始として解釈
 *   3. Notion 固有の記号を変換:
 *        •        → そのまま保持（Unicode 箇条書き）
 *        —- / ——  → — (区切り線の代替）
 *        []       → ☐ (未チェックチェックボックス)
 *        [x]      → ☑ (チェック済みチェックボックス)
 */
function preprocessNotionMarkdown(md) {
    const lines = md.split('\n');
    const output = [];
    let i = 0;

    while (i < lines.length) {
        const trimmed = lines[i].trim();

        if (trimmed.startsWith('|')) {
            // テーブルブロックを収集（空行まで）
            const block = [];
            while (i < lines.length && lines[i].trim() !== '') {
                block.push(lines[i]);
                i++;
            }
            // セパレータ行があれば Notion 形式のテーブルとして処理
            const hasSep = block.some(l => /^\|[\s\-:|]+\|/.test(l.trim()));
            if (hasSep) {
                output.push(..._normalizeNotionTable(block));
            } else {
                output.push(...block);
            }
        } else {
            output.push(lines[i]);
            i++;
        }
    }

    return output.join('\n');
}

/**
 * Notion 形式の複数行テーブルブロックを、
 * 単一行の GFM テーブル行の配列に変換する。
 *
 * 判定: 先頭に | があり末尾に | がない行を複数行セルの開始とし、
 *       末尾が | の行まで収集して改行を <br> に変換する。
 */
function _normalizeNotionTable(lines) {
    const result = [];
    let i = 0;

    while (i < lines.length) {
        const t = lines[i].trim();

        if (t.startsWith('|') && !t.endsWith('|')) {
            // 先頭に | があるが末尾に | がない → 複数行セルの開始
            // | で終わる行まで収集し、間の改行を全て <br> に変換
            const parts = [t];
            i++;
            while (i < lines.length) {
                const next = lines[i].trim();
                if (next === '') break; // 安全策: 空行で打ち切り
                parts.push(next);
                i++;
                if (next.endsWith('|')) break;
            }
            const joined = parts.join('<br>');
            result.push(joined);
        } else {
            result.push(t);
            i++;
        }
    }

    return result;
}

/**
 * 一部ドキュメントで使われる全角混在の目次表記を、標準的なMarkdownリンクへ正規化する。
 * 例: 1．［項目］（#見出し） → 1. [項目](#見出し)
 */
function normalizeLegacyJapaneseTocNotation(md) {
    let normalized = md;

    // "##目次" のような見出しを "## 目次" に正規化
    normalized = normalized.replace(/^(\s*#{1,6})(目次)\s*$/gm, '$1 $2');

    // 全角/半角記号が混在した目次リンク形式を標準リンクへ寄せる
    normalized = normalized.replace(
        /^(\s*\d+)\s*[\.．]\s*[［\[](.+?)[\]］]\s*[（(]\s*[#＃]([^)）\s]+)\s*[)）]\s*$/gm,
        '$1. [$2](#$3)'
    );

    return normalized;
}

/**
 * 読み込んだテーブルの空セルにプレースホルダを入れる。
 * DOM上で完全に空の td/th は高さが潰れやすいため、
 * 内部生成時と同じく non-breaking space を補う。
 * @param {HTMLElement} root
 */
/**
 * エディタ（または任意のルート要素）内のタスクリスト DOM を唯一の正規形へ統一する。
 *
 * 正規形:
 *   <ul class="contains-task-list">
 *     <li class="task-list-item"><input type="checkbox">本文...<ul>...</ul></li>
 *   </ul>
 *
 * - marked が Loose List として出力した <li><p><input type="checkbox">...</p></li> の <p> を展開
 * - disabled 属性を解除してクリック操作を可能にする
 * - チェックボックス直後の不要な先頭空白・改行を除去し、空項目には ZWSP を補う
 *
 * @param {HTMLElement} [root]
 */
function normalizeTaskListDom(root) {
    const target = root || (typeof editor !== 'undefined' ? editor : null);
    if (!target) return;

    const doc = target.ownerDocument || document;

    target.querySelectorAll('li').forEach(li => {
        if (li.closest('pre, code')) return;

        const directCb = li.querySelector(':scope > input[type="checkbox"]');
        const looseCb = !directCb ? li.querySelector(':scope > p:first-child > input[type="checkbox"]') : null;
        const cb = directCb || looseCb;
        if (!cb) return;

        cb.removeAttribute('disabled');

        // Loose List: li 直下の <p> を展開して <input> とインライン内容を li 直下へ引き上げる
        const directParagraphs = Array.from(li.children).filter(el => el.tagName === 'P');
        if (directParagraphs.length > 0) {
            directParagraphs.forEach((p, idx) => {
                // 2 段落目以降は段落区切りとして <br> を挿入して改行を維持
                if (idx > 0) {
                    li.insertBefore(doc.createElement('br'), p);
                }
                while (p.firstChild) {
                    li.insertBefore(p.firstChild, p);
                }
                p.remove();
            });
        }

        // チェックボックスを必ず li の先頭子ノードにする（前に空白テキストノードがあれば除去）
        while (cb.previousSibling) {
            if (cb.previousSibling.nodeType === Node.TEXT_NODE && cb.previousSibling.textContent.trim() === '') {
                cb.previousSibling.remove();
            } else {
                break;
            }
        }

        // チェックボックス直後の先頭空白・改行を除去（CSS の column-gap で間隔を統一するため）
        if (cb.nextSibling && cb.nextSibling.nodeType === Node.TEXT_NODE) {
            cb.nextSibling.textContent = cb.nextSibling.textContent.replace(/^[ \t\r\n]+/, '');
        }

        // 子リスト（ul/ol）を除いた自身の本文が空かどうかを判定
        let hasInlineContent = false;
        for (let n = cb.nextSibling; n; n = n.nextSibling) {
            if (n.nodeType === Node.ELEMENT_NODE) {
                if (n.tagName === 'UL' || n.tagName === 'OL') continue;
                hasInlineContent = true;
                break;
            }
            if (n.nodeType === Node.TEXT_NODE && n.textContent.replace(/[\s\u200B]/g, '') !== '') {
                hasInlineContent = true;
                break;
            }
        }

        if (!hasInlineContent) {
            // 既存の空テキストノードがあれば ZWSP に揃え、無ければ cb 直後に挿入
            if (cb.nextSibling && cb.nextSibling.nodeType === Node.TEXT_NODE) {
                cb.nextSibling.textContent = '\u200B';
            } else {
                li.insertBefore(doc.createTextNode('\u200B'), cb.nextSibling);
            }
        }

        li.classList.add('task-list-item');
        if (li.parentElement && (li.parentElement.tagName === 'UL' || li.parentElement.tagName === 'OL')) {
            li.parentElement.classList.add('contains-task-list');
        }
    });

    // タスクリスト以外のチェックボックスがあれば同様に disabled を解除
    target.querySelectorAll('input[type="checkbox"][disabled]').forEach(cb => {
        cb.removeAttribute('disabled');
    });
}

function ensureTableCellPlaceholders(root) {
    if (!root) return;

    root.querySelectorAll('table td, table th').forEach(cell => {
        if (!cell.children.length && cell.textContent.trim() === '') {
            cell.innerHTML = '&nbsp;';
        }
    });
}



/**
 * Markdown 文字列からコードブロック（フェンスコード）および任意でインラインコードを
 * 退避した状態で変換関数を適用し、元のコード内容を 1 文字も変えずに復元する。
 *
 * - フェンス判定は CommonMark 準拠（行頭 0-3 スペース + 3個以上の ` または ~）
 * - 復元は関数渡し置換で行うため、コード内の $, $&, $1, $$ などが特殊展開されない
 *
 * @param {string} md
 * @param {(protectedText: string) => string} transformFn
 * @param {{ protectInlineCode?: boolean }} [options]
 * @returns {string}
 */
function transformOutsideCodeBlocks(md, transformFn, options = {}) {
    if (typeof md !== 'string' || !md || typeof transformFn !== 'function') {
        return md;
    }

    const protectInlineCode = !!options.protectInlineCode;
    const blocks = [];

    // 入力テキストと衝突しないプレースホルダ接頭辞を決定
    let tokenPrefix = '\uE000SUMARK_CODE_';
    while (md.includes(tokenPrefix)) {
        tokenPrefix += '_';
    }
    const tokenSuffix = '\uE001';

    const stash = (raw) => {
        const id = blocks.length;
        blocks.push(raw);
        return `${tokenPrefix}${id}${tokenSuffix}`;
    };

    // 1. 行単位の状態機械でフェンスコードブロックを退避
    const lines = md.split('\n');
    const outLines = [];
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;
    let fenceBuffer = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNoCr = line.endsWith('\r') ? line.slice(0, -1) : line;

        if (!inFence) {
            const openMatch = lineNoCr.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
            if (openMatch) {
                const marker = openMatch[1];
                const info = openMatch[2];
                // CommonMark: バッククォートフェンスの info string に ` を含む場合は通常行（インラインコード等）
                if (!(marker[0] === '`' && info.includes('`'))) {
                    inFence = true;
                    fenceChar = marker[0];
                    fenceLen = marker.length;
                    fenceBuffer = [line];
                    continue;
                }
            }
            outLines.push(line);
        } else {
            fenceBuffer.push(line);
            const closeRegex = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
            if (closeRegex.test(lineNoCr)) {
                outLines.push(stash(fenceBuffer.join('\n')));
                inFence = false;
                fenceChar = '';
                fenceLen = 0;
                fenceBuffer = [];
            }
        }
    }

    // 閉じられていないフェンスも EOF までコードブロックとして保護
    if (inFence && fenceBuffer.length > 0) {
        outLines.push(stash(fenceBuffer.join('\n')));
    }

    let protectedText = outLines.join('\n');

    // 2. 必要に応じてインラインコードスパン（`...`, ``...`` 等）も退避
    if (protectInlineCode) {
        protectedText = protectedText.replace(/(`+)([^\n]*?)\1/g, (match) => stash(match));
    }

    // 3. 非コード領域のみに変換を適用
    let transformed = transformFn(protectedText);

    // 4. 退避したコードブロック・インラインコードをそのまま復元（$ 特殊展開を防ぐため関数渡し）
    if (blocks.length > 0) {
        const escapedPrefix = tokenPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const restoreRegex = new RegExp(`${escapedPrefix}(\\d+)${tokenSuffix}`, 'g');
        // ネスト退避（インラインコード→フェンスの順など）があっても確実に復元できるよう最大2パス
        for (let pass = 0; pass < 2; pass++) {
            if (!transformed.includes(tokenPrefix)) break;
            transformed = transformed.replace(restoreRegex, (_, idx) => {
                const raw = blocks[Number(idx)];
                return raw !== undefined ? raw : '';
            });
        }
    }

    return transformed;
}

/**
 * marked.parse() に渡す前の共通 Markdown 前処理。
 * すべての正規表現正規化をコードブロック保護下で一元的に実行する。
 * @param {string} md
 * @returns {string}
 */
function preprocessMarkdownForMarked(md) {
    if (typeof md !== 'string' || !md) return '';

    return transformOutsideCodeBlocks(md, (text) => {
        let out = text;

        // タスクリスト項目を正規化（GFMでは [x]/[ ] の直後に空白が必要）
        // 例: "- [x]"（空白なし）→ "- [x] "（空白あり）
        out = out.replace(/^(\s*[-*+]\s+\[[ xX]\])([^\s]|$)/gm, '$1 $2');
        // 空タスク項目（[x]後ろが空白/NBSPのみ）は marked 認識のため ZWSP が必要
        out = out.replace(/^(\s*[-*+]\s+\[[ xX]\])\s*$/gm, '$1 \u200B');

        // インデントされた単独 '-' が Setext H2 見出しと誤解釈されるのを防ぐ
        // （例: ネストリスト末尾空項目 "- 3\n    -" で marked が "3\n-" を H2 と解釈）
        // 対象はインデント行のみ（"Title\n-" のようなトップレベルSetextには影響しない）
        out = out.replace(/^(\s+)-(\s*)$/gm, '$1- \u200B');

        // Notion エクスポート形式の複数行テーブルセルを正規化
        out = preprocessNotionMarkdown(out);

        // 過去ドキュメントの非標準TOC表記を標準Markdownリンクに寄せる
        out = normalizeLegacyJapaneseTocNotation(out);

        return out;
    });
}

function setMarkdown(md, options = {}) {
    const originalMd = typeof md === 'string' ? md : '';
    console.log('[setMarkdown] called, md.length:', originalMd.length);
    const editorEl = editor || document.getElementById('editor');
    if (!editorEl) {
        console.error('[setMarkdown] editor element not found');
        return;
    }
    if (!editor) {
        editor = editorEl;
    }

    beginProgrammaticEditorUpdate();

    try {
        // リセット: グローバル状態をクリア（複数ページロード時のメモリリーク防止）
        resetGlobalState();
        
        if (typeof marked === 'undefined') {
            editorEl.textContent = md;
            return;
        }

        // 先頭の YAML Frontmatter を抽出（marked に水平線・Setext見出しと誤認させない）
        let extractedFrontmatter = null;
        if (typeof extractYamlFrontmatter === 'function') {
            const fmResult = extractYamlFrontmatter(md);
            extractedFrontmatter = fmResult.frontmatter;
            md = fmResult.body;
        }

        // 脚注定義（[^id]: ...）と略語定義（*[ABBR]: Title）をコードブロック保護下で抽出
        let extractedFootnotes = null;
        if (typeof extractFootnotes === 'function') {
            extractedFootnotes = extractFootnotes(md);
            md = extractedFootnotes.body;
        }
        let extractedAbbreviations = [];
        if (typeof extractAbbreviations === 'function') {
            const abbrResult = extractAbbreviations(md);
            extractedAbbreviations = abbrResult.abbreviations;
            md = abbrResult.body;
        }

        // コードブロックを保護した共通前処理を実行（タスク正規化・インデント'-'・Notion表・TOC正規化）
        const preprocessed = preprocessMarkdownForMarked(md);

        // 数式拡張 → 拡張構文（ハイライト・上付き・下付き・脚注参照・定義リスト）の順で登録を保証
        if (typeof configureMarkedMathExtension === 'function') {
            configureMarkedMathExtension();
        }
        if (typeof configureMarkedExtendedSyntax === 'function') {
            configureMarkedExtendedSyntax();
        }

        if (extractedFootnotes && typeof setActiveFootnoteContext === 'function') {
            setActiveFootnoteContext(extractedFootnotes.definitions);
        }

        let dirtyHtml = '';
        let footnoteRefOrder = [];
        try {
            dirtyHtml = marked.parse(preprocessed);
            if (typeof getActiveFootnoteOrder === 'function') {
                footnoteRefOrder = getActiveFootnoteOrder();
            }
        } finally {
            if (typeof clearActiveFootnoteContext === 'function') {
                clearActiveFootnoteContext();
            }
        }

        // カスタムUI要素を維持しつつ、XSS対策としてHTMLをサニタイズ
        const cleanHtml = typeof DOMPurify !== 'undefined' ? DOMPurify.sanitize(dirtyHtml, {
        ALLOWED_TAGS: [
            'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'ul', 'ol', 'li', 'dl', 'dt', 'dd',
            'blockquote', 'pre', 'code', 'hr',
            'br', 'strong', 'em', 'del', 's', 'mark', 'sup', 'sub', 'abbr', 'a', 'img',
            'table', 'thead', 'tbody', 'tr', 'th', 'td',
            'details', 'summary',  // toggle, frontmatter & abbr definitions support
            'div', 'span', 'input', 'select', 'option', 'button', 'textarea',  // custom elements containers
        ],
        ALLOWED_ATTR: [
            'href', 'title', 'src', 'alt', 'width', 'height',
            'class', 'id', 'style', 'align',
            'type', 'checked', 'disabled', 'value', 'rows', 'spellcheck', 'placeholder',
            'open',
            'contenteditable',
            'data-mermaid-source', 'data-math', 'data-wrap', 'data-callout', 'data-frontmatter', 'data-frontmatter-raw',
        ],
        ALLOW_DATA_ATTR: true,
        ALLOWED_URI_REGEXP: DOMPURIFY_URI_REGEXP,
        }) : dirtyHtml;
        
        try {
            // オフスクリーン DOM 上で全 <img> のパスを一元解決してからエディタへ反映する
            // （未解決の相対パスで不要な404リクエストが発生するのを防ぎ、元パスを data-orig-src に保持）
            const baseFilePath = (options && options.baseFilePath)
                || (typeof getActiveTab === 'function' && getActiveTab() ? getActiveTab().filePath : null);
            if (typeof resolveImagesInDomContainer === 'function') {
                const tpl = document.createElement('template');
                tpl.innerHTML = cleanHtml;
                resolveImagesInDomContainer(tpl.content, baseFilePath);
                editorEl.replaceChildren(tpl.content);
            } else {
                editorEl.innerHTML = cleanHtml;
            }
            console.log('[setMarkdown] editor.innerHTML length:', editorEl.innerHTML.length);
            ensureTableCellPlaceholders(editorEl);
            if (extractedFrontmatter !== null && typeof createFrontmatterElement === 'function') {
                const fmEl = createFrontmatterElement(extractedFrontmatter, false);
                editorEl.insertBefore(fmEl, editorEl.firstChild);
                if (editorEl.children.length === 1) {
                    const emptyP = document.createElement('p');
                    emptyP.innerHTML = '<br>';
                    editorEl.appendChild(emptyP);
                }
            }
        } catch (e) {
            console.error('[setMarkdown] Exception:', e);
        }

        // タスクリスト DOM を正規形へ統一し、チェックボックスを操作可能にする
        normalizeTaskListDom(editorEl);

        // コードブロックをハイライト
        editorEl.querySelectorAll('pre code').forEach(block => {
            if (typeof hljs !== 'undefined') {
                hljs.highlightElement(block);
            }
        });

        // Mermaid図を描画
        renderMermaidBlocks();

        // KaTeX数式を描画
        renderMathBlocks();

        // 解析済みMarkdownからTOCコンテナを再構築し、見出しID復元と削除ボタン付与を行う
        reconstructTocContainers();
        restoreTocHeadingIds();
        ensureHeadingIdsForInPageLinks();
        setupTocDeleteButtons();

        // コードブロックへ行番号を追加
        updateAllLineNumbers();

        // コードブロックのコピー/折り返しUI初期化を保証（レース対策経路）
        if (typeof addCopyButtonsToCodeBlocks === 'function') {
            addCopyButtonsToCodeBlocks();
            editorEl.querySelectorAll('pre').forEach(pre => {
                if (typeof setupCodeWrapButton === 'function') {
                    setupCodeWrapButton(pre);
                }
            });
        }
        
        // コード折り返し状態を復元
        restoreCodeWrapStates();

        // トグルブロックをセットアップ
        setupToggleBlocks();

        // コールアウト・YAML Frontmatter をセットアップ
        if (typeof setupCalloutBlocks === 'function') {
            setupCalloutBlocks(editorEl);
        }
        if (typeof setupFrontmatterBlocks === 'function') {
            setupFrontmatterBlocks(editorEl);
        }

        // 脚注セクションを末尾へ追加し、クリックジャンプ・ツールチップをセットアップ
        if (extractedFootnotes && extractedFootnotes.definitions.size > 0 && typeof appendFootnotesSection === 'function') {
            appendFootnotesSection(editorEl, extractedFootnotes.definitions, footnoteRefOrder, extractedFootnotes.defOrder);
        }
        if (typeof setupFootnoteInteractions === 'function') {
            setupFootnoteInteractions(editorEl);
        }

        // 略語（<abbr>）を本文へ適用し、編集・保存用の略語定義ブロックを末尾へ追加
        if (extractedAbbreviations.length > 0) {
            if (typeof applyAbbreviationsToDom === 'function') {
                applyAbbreviationsToDom(editorEl, extractedAbbreviations);
            }
            if (typeof createAbbrDefinitionsElement === 'function') {
                const abbrBlock = createAbbrDefinitionsElement(extractedAbbreviations, false);
                editorEl.appendChild(abbrBlock);
            }
        }
        if (typeof setupAbbrDefinitionsBlocks === 'function') {
            setupAbbrDefinitionsBlocks(editorEl);
        }
        
        // altテキスト表示用の画像エラーハンドリングをセットアップ
        // ハンドラは img.complete を見るため同期呼び出しで即時失敗検知できる
        setupImageErrorHandling();

        // 末尾がコードブロック・表等のブロック要素でも下に入力できるよう編集用段落を保証
        if (typeof ensureEditableEnd === 'function') {
            ensureEditableEnd();
        }
        
        // DOMPurify未読込時は警告ログを出す
        if (typeof DOMPurify === 'undefined') {
            console.warn('[WARN] DOMPurify not loaded - XSS protection unavailable');
        }

        // ソースモード表示中にファイルを開く・再読み込みした場合もソースエディタへ同期
        if (typeof syncSourceEditorFromMarkdown === 'function') {
            syncSourceEditorFromMarkdown(originalMd);
        }
    } finally {
        endProgrammaticEditorUpdate();
    }
}
