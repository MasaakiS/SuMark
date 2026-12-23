// =====================================================
// SuMark - ファイル操作モジュール
// =====================================================

// file:// URL で渡されたパスを正規化する（特にWindows向け）
function normalizeFilePath(rawPath) {
    if (!rawPath) return rawPath;
    let p = rawPath.trim();

    // 分岐が多い理由は「同じファイルを同じ文字列表現へ寄せる」ため。
    // これをしないと、OSや入力経路ごとにパス表現が揺れて重複タブ判定が壊れる。

    // file:// スキームを除去する
    if (p.startsWith('file://')) {
        const rest = p.substring('file://'.length);
        if (/^\/[A-Za-z]:[\\/]/.test(rest)) {
            // file:///C:/... → C:/...
            p = rest.substring(1);
        } else if (rest.startsWith('//')) {
            // file:////server/share/... → //server/share/... (UNC)
            p = rest;
        } else if (rest.startsWith('/')) {
            // file:///Users/... → /Users/... (POSIX)
            p = rest;
        } else {
            // file://server/share/... → //server/share/... (UNC)
            p = '//' + rest;
        }
    }

    // パーセントエンコード文字（空白・非ASCIIなど）を復号
    try {
        p = decodeURIComponent(p);
    } catch (e) {
        // 不正なエスケープは無視
    }

    // UNCパス（\\server\share / //server/share）を判定
    const isUNC = /^\\\\|^\/\//.test(p);

    // 区切り文字を正規化
    p = p.replace(/\\/g, '/');

    // 余分なスラッシュを畳み込む（UNC先頭の // は維持）
    if (isUNC) {
        // UNC先頭の // を保持しつつ残りを正規化
        p = '//' + p.substring(2).replace(/\/+/g, '/');
    } else {
        p = p.replace(/\/+/g, '/');
    }

    return p;
}

async function newFile() {
    createTab(null, '無題', '<p><br></p>');
    editor.focus();
}

// ファイルを読み込み、エディタ表示用の前処理済み Markdown を返す共通ヘルパー
async function readAndPrepareMarkdownFile(normalizedFilePath) {
    let contents = await readTextFile(normalizedFilePath);

    // 画像パス解決は setMarkdown() 内の DOM ベース一元処理（resolveImagesInDomContainer）で行う。
    // ここでは CSV リンクの展開のみ実行する。
    const lastSlash = Math.max(normalizedFilePath.lastIndexOf('/'), normalizedFilePath.lastIndexOf('\\'));
    const fileDir = normalizedFilePath.substring(0, lastSlash);
    try {
        contents = await resolveRelativeCsvLinks(contents, fileDir);
    } catch (err) {
        console.warn('[DEBUG readAndPrepareMarkdownFile] CSV link resolution failed (non-critical):', err.message);
    }

    // タスクリスト正規化・Notion テーブル前処理等は setMarkdown() 内の
    // preprocessMarkdownForMarked() でコードブロック保護下に一元実行する
    return contents;
}

// 指定パスからファイルを開く（ダイアログ/ドラッグ&ドロップ共通）
async function openFileFromPath(filePath) {
    try {
        // file:// URL をローカルファイルパスへ正規化
        const normalizedFilePath = normalizeFilePath(filePath);
        console.log('[DEBUG openFileFromPath START] filePath:', filePath, 'normalized:', normalizedFilePath);
        
        // 既に開いているファイルか確認
        const existingTab = tabs.find(t => t.filePath === normalizedFilePath);
        if (existingTab) {
            console.log('[DEBUG openFileFromPath] File already open, switching tab');
            switchTab(existingTab.id);
            if (typeof addRecentFile === 'function') {
                addRecentFile(normalizedFilePath);
            }
            return;
        }

        console.log('[DEBUG openFileFromPath] Reading file...');
        const contents = await readAndPrepareMarkdownFile(normalizedFilePath);
        console.log('[DEBUG openFileFromPath] File prepared, contents length:', contents.length);

        console.log('[DEBUG openFileFromPath] Creating tab...');
        const filename = normalizedFilePath.split('/').pop().split('\\').pop();
        const tab = createTab(normalizedFilePath, filename, '<p><br></p>');
        setMarkdown(contents);
        tab.content = editor.innerHTML;

        // ファイル読込直後をUndo履歴の起点にする
        // （空タブ作成時の履歴が残ると、Ctrl+Zで空ページまで戻ってしまうため）
        undoStack = [];
        redoStack = [];
        currentState = null;
        saveEditorState();
        if (typeof addRecentFile === 'function') {
            addRecentFile(normalizedFilePath);
        }
        if (typeof recordTabFileMtime === 'function') {
            await recordTabFileMtime(tab);
        }
        if (typeof scheduleSessionSave === 'function') {
            scheduleSessionSave(300);
        }
        console.log('[DEBUG openFileFromPath] SUCCESS');

    } catch (err) {
        console.error('[ERROR openFileFromPath] Exception:', err);
        console.error('[ERROR openFileFromPath] Stack:', err.stack);
        console.error('[ERROR openFileFromPath] Message:', err.message);
        showError('ファイルを開くことができません: ' + (err.message || String(err)));
        throw err;
    }
}

async function openFile() {
    try {
        const selected = await tauriOpen({
            multiple: true,
            filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }]
        });

        if (selected) {
            // 単一選択/複数選択の両方に対応
            const files = Array.isArray(selected) ? selected : [selected];
            for (const filePath of files) {
                await openFileFromPath(filePath);
            }
        }
    } catch (err) {
        console.error('Error opening file:', err);
        showError('ファイルを開けませんでした: ' + err);
    }
}

// ========== 画像パス解決・URL変換（DOMベース一元処理） ==========

/**
 * パスがネットワーク共有パス（UNC / macOS SMB / Linux GVFS 等）か判定する
 * @param {string} p
 * @returns {boolean}
 */
function isNetworkFilePath(p) {
    if (!p || typeof p !== 'string') return false;
    const normalized = p.replace(/\\/g, '/');
    return (
        normalized.startsWith('//') ||
        /^\/Volumes\//i.test(normalized) ||
        /^\/run\/user\/\d+\/gvfs\//i.test(normalized) ||
        /^\/mnt\//i.test(normalized)
    );
}

/**
 * Tauri asset プロトコル URL か判定する（macOS / Linux / Windows HTTP・HTTPS 全形式対応）
 * @param {string} url
 * @returns {boolean}
 */
function isAssetProtocolUrl(url) {
    if (!url || typeof url !== 'string') return false;
    return (
        url.startsWith('asset://localhost/') ||
        url.startsWith('http://asset.localhost/') ||
        url.startsWith('https://asset.localhost/')
    );
}

/**
 * Tauri asset プロトコル URL をローカル/UNC 絶対パスへデコードする
 * @param {string} url
 * @returns {string|null}
 */
function assetUrlToAbsPath(url) {
    if (!url || typeof url !== 'string') return null;
    const prefixes = [
        'asset://localhost/',
        'http://asset.localhost/',
        'https://asset.localhost/',
    ];
    for (const prefix of prefixes) {
        if (url.startsWith(prefix)) {
            const raw = url.substring(prefix.length);
            try {
                return normalizeFilePath(decodeURIComponent(raw));
            } catch (e) {
                return normalizeFilePath(raw);
            }
        }
    }
    return null;
}

/**
 * 基準ディレクトリと相対/絶対パスから正規化済み絶対パスを生成する。
 * `..` や `.` を安全に解決し、POSIXルート(`/`)・Windowsドライブ(`C:`)・UNC(`//server/share`)の境界を壊さない。
 * @param {string|null} baseDir
 * @param {string} rawPath
 * @returns {string|null}
 */
function resolveAbsoluteImagePath(baseDir, rawPath) {
    if (!rawPath || typeof rawPath !== 'string') return null;

    let target = rawPath.trim();
    if (target.startsWith('<') && target.endsWith('>') && target.length > 2) {
        target = target.slice(1, -1).trim();
    }

    // file:// URL はローカル/UNC絶対パスへ正規化
    if (/^file:\/\//i.test(target)) {
        return normalizeFilePath(target);
    }

    // パーセントエンコード（Notion書き出し・VS Code等）を安全に復号
    let decoded = target;
    try {
        decoded = decodeURIComponent(target);
    } catch (e) {
        decoded = target;
    }

    const isTargetUNC = /^\\\\|^\/\//.test(decoded);
    decoded = decoded.replace(/\\/g, '/');

    // 絶対パス判定: UNC / Windows ドライブ / POSIX ルート
    if (isTargetUNC) {
        return normalizeDotSegments('//' + decoded.substring(2).replace(/\/+/g, '/'));
    }
    if (/^[A-Za-z]:\//.test(decoded)) {
        return normalizeDotSegments(decoded.replace(/\/+/g, '/'));
    }
    if (decoded.startsWith('/')) {
        return normalizeDotSegments(decoded.replace(/\/+/g, '/'));
    }

    // 相対パス: baseDir が無ければ解決不可
    if (!baseDir) return null;

    const normalizedBase = normalizeFilePath(baseDir).replace(/\/$/, '');
    return normalizeDotSegments(normalizedBase + '/' + decoded);
}

/**
 * パス中の `.` / `..` セグメントを安全に正規化する（UNC・Windowsドライブ・POSIX対応）
 * @param {string} fullPath
 * @returns {string}
 */
function normalizeDotSegments(fullPath) {
    if (!fullPath) return fullPath;

    let prefix = '';
    let rest = fullPath;

    if (fullPath.startsWith('//')) {
        // UNC: //server/share/... → プレフィックスとして //server/share を保護
        const parts = fullPath.substring(2).split('/').filter(Boolean);
        if (parts.length >= 2) {
            prefix = '//' + parts[0] + '/' + parts[1];
            rest = parts.slice(2).join('/');
        } else {
            return fullPath;
        }
    } else if (/^[A-Za-z]:\//.test(fullPath)) {
        // Windows: C:/...
        prefix = fullPath.substring(0, 2);
        rest = fullPath.substring(3);
    } else if (fullPath.startsWith('/')) {
        // POSIX: /...
        prefix = '';
        rest = fullPath.substring(1);
    }

    const segments = [];
    for (const seg of rest.split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') {
            if (segments.length > 0) {
                segments.pop();
            }
        } else {
            segments.push(seg);
        }
    }

    if (fullPath.startsWith('//')) {
        return segments.length > 0 ? prefix + '/' + segments.join('/') : prefix;
    }
    if (/^[A-Za-z]:\//.test(fullPath)) {
        return prefix + '/' + segments.join('/');
    }
    if (fullPath.startsWith('/')) {
        return '/' + segments.join('/');
    }
    return segments.join('/');
}

/**
 * <img> の src 属性値を解析し、表示用 URL と元パス情報を返す
 * @param {string} rawSrc
 * @param {string|null} baseFilePath
 * @returns {{ kind: string, origSrc: string, resolvedPath: string|null, displayUrl: string, isNetworkPath: boolean }}
 */
function resolveImageSource(rawSrc, baseFilePath) {
    const origSrc = String(rawSrc || '').trim();
    if (!origSrc) {
        return { kind: 'empty', origSrc: '', resolvedPath: null, displayUrl: '', isNetworkPath: false };
    }

    if (/^data:/i.test(origSrc)) {
        return { kind: 'data', origSrc, resolvedPath: null, displayUrl: origSrc, isNetworkPath: false };
    }
    if (/^blob:/i.test(origSrc)) {
        return { kind: 'blob', origSrc, resolvedPath: null, displayUrl: origSrc, isNetworkPath: false };
    }
    if (isAssetProtocolUrl(origSrc)) {
        const abs = assetUrlToAbsPath(origSrc);
        return {
            kind: 'asset',
            origSrc,
            resolvedPath: abs,
            displayUrl: origSrc,
            isNetworkPath: isNetworkFilePath(abs || ''),
        };
    }
    if (/^https?:\/\//i.test(origSrc)) {
        return { kind: 'web', origSrc, resolvedPath: null, displayUrl: origSrc, isNetworkPath: true };
    }

    // ローカル / UNC / file:// / 相対パス
    let baseDir = null;
    if (baseFilePath) {
        const normalizedFile = normalizeFilePath(baseFilePath);
        const lastSlash = normalizedFile.lastIndexOf('/');
        if (lastSlash >= 0) {
            baseDir = normalizedFile.substring(0, lastSlash);
        }
    }

    const resolvedPath = resolveAbsoluteImagePath(baseDir, origSrc);
    if (!resolvedPath) {
        return { kind: 'local', origSrc, resolvedPath: null, displayUrl: origSrc, isNetworkPath: false };
    }

    const isNet = isNetworkFilePath(resolvedPath);
    let displayUrl = origSrc;
    if (typeof window !== 'undefined' && window.__TAURI__ && typeof testConvertFileSrc === 'function') {
        try {
            const converted = testConvertFileSrc(resolvedPath);
            if (converted) {
                displayUrl = converted;
            }
        } catch (err) {
            console.warn('[resolveImageSource] convertFileSrc failed:', resolvedPath, err);
        }
    }

    return {
        kind: 'local',
        origSrc,
        resolvedPath,
        displayUrl,
        isNetworkPath: isNet,
    };
}

/**
 * 相対画像パス内の空白文字のみをパーセントエンコードする（日本語等の可読性を維持）
 * Markdown 記法と HTML <img> 属性の両方で安全に扱える形式にする。
 * @param {string} relPath
 * @returns {string}
 */
function encodeRelativeImagePath(relPath) {
    if (!relPath || typeof relPath !== 'string') return '';
    return relPath.replace(/\s/g, (ch) => encodeURIComponent(ch));
}

/**
 * 旧バージョンで混入した Tauri asset URL の参照先が見つからない場合に、
 * 現在開いている MD ファイルの基準ディレクトリから同名画像の復元候補を生成する。
 * @param {string} brokenAbsPath
 * @param {string|null} baseDir
 * @returns {Array<{ absPath: string, relPath: string }>}
 */
function buildAssetRecoveryCandidates(brokenAbsPath, baseDir) {
    if (!brokenAbsPath || !baseDir) return [];

    const cleanBroken = String(brokenAbsPath).split(/[?#]/)[0].replace(/\\/g, '/');
    const brokenParts = cleanBroken.split('/').filter(Boolean);
    if (brokenParts.length === 0) return [];

    const fileName = brokenParts[brokenParts.length - 1];
    if (!fileName || fileName === '.' || fileName === '..') return [];

    const parentDirName = brokenParts.length >= 2 ? brokenParts[brokenParts.length - 2] : '';
    const normBaseDir = normalizeFilePath(baseDir).replace(/\/$/, '');
    if (!normBaseDir) return [];

    const baseParts = normBaseDir.split('/').filter(Boolean);
    const baseDirName = baseParts.length > 0 ? baseParts[baseParts.length - 1] : '';

    const candidates = [];
    const seen = new Set();
    const pushCandidate = (absPath, rawRelPath) => {
        if (!absPath || seen.has(absPath)) return;
        seen.add(absPath);
        candidates.push({
            absPath,
            relPath: encodeRelativeImagePath(rawRelPath),
        });
    };

    // 1. サブフォルダ構成が一致する場合（例: images/pic.png 等）を優先
    if (parentDirName && parentDirName !== '.' && parentDirName !== '..' && parentDirName !== baseDirName) {
        pushCandidate(normBaseDir + '/' + parentDirName + '/' + fileName, parentDirName + '/' + fileName);
    }

    // 2. 同一フォルダ直下の同名ファイル
    pushCandidate(normBaseDir + '/' + fileName, fileName);

    return candidates;
}

/**
 * オフスクリーン DOM / コンテナ内の全 <img> 要素の src を表示用 URL へ一元解決し、
 * 元の Markdown 記述を data-orig-src に保持する。
 * @param {DocumentFragment|Element} container
 * @param {string|null} baseFilePath
 */
function resolveImagesInDomContainer(container, baseFilePath) {
    if (!container || !container.querySelectorAll) return;

    let baseDir = null;
    if (baseFilePath) {
        const normalizedBaseFile = normalizeFilePath(baseFilePath);
        const lastSlash = normalizedBaseFile.lastIndexOf('/');
        if (lastSlash >= 0) {
            baseDir = normalizedBaseFile.substring(0, lastSlash);
        }
    }

    const images = container.querySelectorAll('img');
    images.forEach((img) => {
        const existingOrig = img.getAttribute('data-orig-src');
        const currentSrc = img.getAttribute('src') || '';
        const sourceToResolve = existingOrig !== null ? existingOrig : currentSrc;
        if (!sourceToResolve) return;

        const info = resolveImageSource(sourceToResolve, baseFilePath);

        // data: / blob: 以外（相対パス・絶対パス・URL・asset URL等）は元パスを data-orig-src に保持
        if (info.kind === 'local' || info.kind === 'web' || info.kind === 'asset') {
            if (existingOrig === null) {
                img.setAttribute('data-orig-src', info.origSrc);
            }
        }

        if (baseDir) {
            img.setAttribute('data-base-dir', baseDir);
        }

        if (info.resolvedPath) {
            img.setAttribute('data-resolved-path', info.resolvedPath);
        }
        if (info.isNetworkPath) {
            img.setAttribute('data-image-network', '1');
        }
        if (info.kind === 'web') {
            img.setAttribute('data-image-kind', 'web');
        } else if (info.kind === 'local' || info.kind === 'asset') {
            img.setAttribute('data-image-kind', 'local');
        }

        if (info.displayUrl && info.displayUrl !== currentSrc) {
            img.setAttribute('src', info.displayUrl);
        }
    });
}

// 後方互換ヘルパー（既存テスト・外部呼び出し向け）
function resolveRelativeImages(markdown, fileDir) {
    // アルゴリズム意図:
    // まず候補を収集し、最後に一括置換することで
    // 走査中の文字列変化による取りこぼしを防ぐ。
    // fileDir をスラッシュ形式へ統一し、末尾スラッシュを除去
    const isUNC = /^\\\\|^\/\//.test(fileDir);
    fileDir = fileDir.replace(/\\/g, '/');
    if (isUNC) {
        fileDir = '//' + fileDir.substring(2).replace(/\/+/g, '/');
    }
    fileDir = fileDir.replace(/\/$/, '');
    console.log('[DEBUG resolveRelativeImages] fileDir:', fileDir);

    // コードフェンス（``` / ~~~）およびインラインコード内の Markdown 記法は
    // 共通ヘルパー transformOutsideCodeBlocks() で保護し、非コード領域のみを変換する。
    const applyImageResolution = (safeMarkdown) => {
        // URL内の入れ子括弧に対応（Notion書き出しなど）
        const imgRegex = /!\[([^\]]*)\]\(([^)]*(?:\([^)]*\)[^)]*)*)\)/g;
        let match;
        const replacements = [];

        while ((match = imgRegex.exec(safeMarkdown)) !== null) {
            const fullMatch = match[0];
            const alt = match[1];
            const rawPath = match[2];

            console.log('[DEBUG resolveRelativeImages] matched image:', fullMatch, 'rawPath:', rawPath);

            // data URI / http(s) / 絶対パス / 既変換のasset URLは除外
            if (rawPath.startsWith('data:') || rawPath.startsWith('http://') ||
                rawPath.startsWith('https://') || rawPath.startsWith('/') ||
                rawPath.startsWith('asset://')) {
                console.log('[DEBUG resolveRelativeImages] skipping:', rawPath);
                continue;
            }

            // パスをURLデコード（Notion書き出しはURLエンコードされる）
            let decodedPath;
            try {
                decodedPath = decodeURIComponent(rawPath);
            } catch (e) {
                decodedPath = rawPath;
            }

            // デコード後パスの区切り文字を正規化
            decodedPath = decodedPath.replace(/\\/g, '/');
            console.log('[DEBUG resolveRelativeImages] decodedPath:', decodedPath);

            // 絶対パスへ解決して asset URL に変換
            const absolutePath = fileDir + '/' + decodedPath;
            console.log('[DEBUG resolveRelativeImages] absolutePath:', absolutePath);
            try {
                const assetUrl = testConvertFileSrc(absolutePath);
                console.log('[DEBUG resolveRelativeImages] assetUrl result:', assetUrl);
                if (assetUrl) {
                    replacements.push({
                        original: fullMatch,
                        replacement: '![' + alt + '](' + assetUrl + ')'
                    });
                    console.log('[DEBUG resolveRelativeImages] replacement added');
                } else {
                    console.warn('convertFileSrc returned empty/null for path:', absolutePath);
                }
            } catch (err) {
                console.warn('Could not convert to asset URL for path:', absolutePath, 'Error:', err.message);
            }
        }

        // 追加対応: 相対パスの HTML <img> タグも変換（width付き画像保存時など）
        const htmlImgRegex = /<img[^>]*src="([^"]+)"[^>]*>/gi;
        while ((match = htmlImgRegex.exec(safeMarkdown)) !== null) {
            const fullMatch = match[0];
            const rawPath = match[1];

            // 絶対URL / data / 既存asset は除外
            if (rawPath.startsWith('data:') || rawPath.startsWith('http://') ||
                rawPath.startsWith('https://') || rawPath.startsWith('/') ||
                rawPath.startsWith('asset://')) {
                continue;
            }

            let decodedPath;
            try {
                decodedPath = decodeURIComponent(rawPath);
            } catch (e) {
                decodedPath = rawPath;
            }

            decodedPath = decodedPath.replace(/\\/g, '/');
            const absolutePath = fileDir + '/' + decodedPath;

            try {
                const assetUrl = testConvertFileSrc(absolutePath);
                if (assetUrl) {
                    const replaced = fullMatch.replace(`src="${rawPath}"`, () => `src="${assetUrl}"`);
                    replacements.push({ original: fullMatch, replacement: replaced });
                }
            } catch (err) {
                console.warn('Could not convert HTML image path to asset URL:', absolutePath, 'Error:', err.message);
            }
        }

        // 置換を適用（$ の特殊解釈を防ぐため関数渡し）
        let result = safeMarkdown;
        for (const r of replacements) {
            result = result.replace(r.original, () => r.replacement);
        }
        console.log('[DEBUG resolveRelativeImages] final result has', replacements.length, 'replacements');
        return result;
    };

    if (typeof transformOutsideCodeBlocks === 'function') {
        return transformOutsideCodeBlocks(markdown, applyImageResolution, { protectInlineCode: true });
    }
    return applyImageResolution(markdown);
}

// Markdown内の相対CSVリンクをインライン表へ変換
async function resolveRelativeCsvLinks(markdown, fileDir) {
    // .csvリンクを抽出（URL内の入れ子括弧にも対応、コードブロック/インラインコードは除外）
    const linkRegex = /\[([^\]]*)\]\(([^)]*(?:\([^)]*\)[^)]*)*\.csv)\)/g;
    const candidates = [];

    const collectCandidates = (safeMarkdown) => {
        let match;
        while ((match = linkRegex.exec(safeMarkdown)) !== null) {
            candidates.push({
                fullMatch: match[0],
                linkText: match[1],
                rawPath: match[2],
            });
        }
        return safeMarkdown;
    };

    if (typeof transformOutsideCodeBlocks === 'function') {
        transformOutsideCodeBlocks(markdown, collectCandidates, { protectInlineCode: true });
    } else {
        collectCandidates(markdown);
    }

    const replacements = [];
    for (const c of candidates) {
        const { fullMatch, linkText, rawPath } = c;

        // http(s) と絶対パスは対象外
        if (rawPath.startsWith('http://') || rawPath.startsWith('https://') || rawPath.startsWith('/')) {
            continue;
        }

        // パスをURLデコード（Notion書き出し対策）
        let decodedPath;
        try {
            decodedPath = decodeURIComponent(rawPath);
        } catch (e) {
            decodedPath = rawPath;
        }

        const absolutePath = fileDir + '/' + decodedPath;

        try {
            const csvText = await readTextFile(absolutePath);
            const table = csvToMarkdownTable(csvText, linkText);
            if (table) {
                replacements.push({ original: fullMatch, replacement: table });
            }
        } catch (err) {
            console.warn('Could not resolve CSV link:', absolutePath, err);
        }
    }

    if (replacements.length === 0) {
        return markdown;
    }

    const applyReplacements = (safeMarkdown) => {
        let result = safeMarkdown;
        for (const r of replacements) {
            result = result.replace(r.original, () => r.replacement);
        }
        return result;
    };

    if (typeof transformOutsideCodeBlocks === 'function') {
        return transformOutsideCodeBlocks(markdown, applyReplacements, { protectInlineCode: true });
    }
    return applyReplacements(markdown);
}

function normalizeFilename(filename) {
    if (!filename || typeof filename !== 'string') {
        return 'Untitled';
    }
    const clean = filename
        .trim()
        .replace(/[\\/\?%\*:\|"<>]/g, '-')
        .replace(/\s+/g, ' ')
        .slice(0, 120);
    return clean || 'Untitled';
}

async function saveFile(defaultPath = null) {
    const tab = getActiveTab();
    if (!tab) return;

    try {
        let filePath = tab.filePath;

        if (!filePath) {
            const saveOptions = {
                filters: [{ name: 'Markdown', extensions: ['md'] }]
            };
            if (defaultPath) {
                saveOptions.defaultPath = defaultPath;
            }
            filePath = await tauriSave(saveOptions);
        }

        if (filePath) {
            let markdown = getMarkdown();
            markdown = await resolveImagesForSave(markdown, filePath);
            const start = Date.now();
            await writeTextFile(filePath, markdown);
            const elapsed = (Date.now() - start) / 1000;
            if (elapsed >= 30) {
                showError('保存に30秒以上かかりました（' + elapsed.toFixed(1) + '秒）。ファイルサイズやストレージの状態をご確認ください。');
            }
            if (typeof clearRecoveredImageMarkers === 'function') {
                clearRecoveredImageMarkers(editor);
            }
            tab.filePath = normalizeFilePath(filePath);
            tab.title = tab.filePath.split('/').pop().split('\\').pop();
            tab.content = editor.innerHTML;
            tab.isModified = false;
            renderTabs();
            updateStatusBar();
            if (typeof addRecentFile === 'function') {
                addRecentFile(tab.filePath);
            }
            if (typeof recordTabFileMtime === 'function') {
                await recordTabFileMtime(tab);
            }
            if (typeof clearTabDraft === 'function') {
                await clearTabDraft(tab);
            }
            if (typeof saveSessionSnapshot === 'function') {
                await saveSessionSnapshot();
            }
        }
    } catch (err) {
        console.error('Error saving file:', err);
        showError('ファイルを保存できませんでした: ' + err);
    }
}

async function saveAsFile() {
    const tab = getActiveTab();
    if (!tab) return;

    try {
        const defaultPath = tab.filePath || (tab.title.endsWith('.md') ? tab.title : tab.title + '.md');
        const filePath = await tauriSave({
            defaultPath: defaultPath,
            filters: [{ name: 'Markdown', extensions: ['md'] }]
        });

        if (filePath) {
            let markdown = getMarkdown();
            markdown = await resolveImagesForSave(markdown, filePath);
            await writeTextFile(filePath, markdown);
            if (typeof clearRecoveredImageMarkers === 'function') {
                clearRecoveredImageMarkers(editor);
            }
            tab.filePath = normalizeFilePath(filePath);
            tab.title = tab.filePath.split('/').pop().split('\\').pop();
            tab.content = editor.innerHTML;
            tab.isModified = false;
            renderTabs();
            updateStatusBar();
            if (typeof addRecentFile === 'function') {
                addRecentFile(tab.filePath);
            }
            if (typeof recordTabFileMtime === 'function') {
                await recordTabFileMtime(tab);
            }
            if (typeof clearTabDraft === 'function') {
                await clearTabDraft(tab);
            }
            if (typeof saveSessionSnapshot === 'function') {
                await saveSessionSnapshot();
            }
        }
    } catch (err) {
        console.error('Error saving file as:', err);
        showError('ファイルを保存できませんでした: ' + err);
    }
}

// asset:// URL を相対パスへ戻し、Base64画像をファイル保存する
async function resolveImagesForSave(markdown, mdFilePath) {
    // パスをスラッシュ形式へ正規化（UNC接頭辞は保持）
    const isUNC = /^\\\\|^\/\//.test(mdFilePath);
    let normalizedPath = mdFilePath.replace(/\\/g, '/');
    if (isUNC) {
        normalizedPath = '//' + normalizedPath.substring(2).replace(/\/+/g, '/');
    }
    const lastSlash = normalizedPath.lastIndexOf('/');
    const fileDir = normalizedPath.substring(0, lastSlash);
    const mdFileName = normalizedPath.substring(lastSlash + 1).replace(/\.md$/i, '');

    // --- 手順1: asset URL を相対パスへ戻す（コードブロック・インラインコードは保護） ---
    // macOS / Linux: asset://localhost/ENCODED_PATH
    // Windows: http://asset.localhost/PATH または https://asset.localhost/PATH
    // すべての形式に対応する（data-orig-src を持たない過去データ・手動編集分の救済）
    const applyAssetUrlResolution = (safeMarkdown) => {
        const replacements = [];
        let match;

        // パターン: ![alt](asset://localhost/...) / http(s)://asset.localhost/... （括弧入りファイル名にも対応）
        const mdAssetRegex = /!\[([^\]]*)\]\(((?:asset:\/\/localhost\/|https?:\/\/asset\.localhost\/)[^)]*(?:\([^)]*\)[^)]*)*)\)/g;
        while ((match = mdAssetRegex.exec(safeMarkdown)) !== null) {
            const fullMatch = match[0];
            const alt = match[1];
            const assetUrl = match[2];
            const absPath = assetUrlToAbsPath(assetUrl);
            if (absPath && absPath.startsWith(fileDir + '/')) {
                const relPath = absPath.substring(fileDir.length + 1);
                replacements.push({ original: fullMatch, replacement: '![' + alt + '](' + relPath + ')' });
            }
        }

        // パターン: <img ... src="asset://localhost/..." ...> / http(s)://asset.localhost/...
        const htmlAssetRegex = /<img[^>]*src="((?:asset:\/\/localhost\/|https?:\/\/asset\.localhost\/)[^"]*)"[^>]*>/gi;
        while ((match = htmlAssetRegex.exec(safeMarkdown)) !== null) {
            const fullMatch = match[0];
            const assetUrl = match[1];
            const absPath = assetUrlToAbsPath(assetUrl);
            if (absPath && absPath.startsWith(fileDir + '/')) {
                const relPath = absPath.substring(fileDir.length + 1);
                const replaced = fullMatch.replace(`src="${assetUrl}"`, () => `src="${relPath}"`);
                replacements.push({ original: fullMatch, replacement: replaced });
            }
        }

        // 置換を適用（$ の特殊解釈を防ぐため関数渡し）
        let replaced = safeMarkdown;
        for (const r of replacements) {
            replaced = replaced.replace(r.original, () => r.replacement);
        }
        return replaced;
    };

    let result = (typeof transformOutsideCodeBlocks === 'function')
        ? transformOutsideCodeBlocks(markdown, applyAssetUrlResolution, { protectInlineCode: true })
        : applyAssetUrlResolution(markdown);

    // --- 手順2: Base64画像（貼り付け由来）をファイル保存（コードブロック・インラインコードは保護） ---
    // 新規画像の保存先ディレクトリを決定
    let imageDir = null;

    // 付随ディレクトリ（Notion形式）を確認
    try {
        const exactDir = fileDir + '/' + mdFileName;
        if (await exists(exactDir)) { imageDir = mdFileName; }
    } catch (e) { /* ignore */ }
    if (!imageDir) {
        const notionHashMatch = mdFileName.match(/^(.+)\s+[0-9a-f]{20,32}$/);
        if (notionHashMatch) {
            try {
                const baseDir = fileDir + '/' + notionHashMatch[1];
                if (await exists(baseDir)) { imageDir = notionHashMatch[1]; }
            } catch (e) { /* ignore */ }
        }
    }
    // Markdown内の既存相対画像パスから推定（コードブロック外のみ対象）
    if (!imageDir) {
        let existingRelDir = null;
        const findExistingImgDir = (safeMarkdown) => {
            const existingImgMatch = safeMarkdown.match(/!\[[^\]]*\]\(([^)]+\/)[^/]+\.[a-zA-Z]+\)/);
            if (existingImgMatch) {
                existingRelDir = existingImgMatch[1].replace(/\/$/, '');
            }
            return safeMarkdown;
        };
        if (typeof transformOutsideCodeBlocks === 'function') {
            transformOutsideCodeBlocks(result, findExistingImgDir, { protectInlineCode: true });
        } else {
            findExistingImgDir(result);
        }
        if (existingRelDir) {
            try {
                if (await exists(fileDir + '/' + existingRelDir)) { imageDir = existingRelDir; }
            } catch (e) { /* ignore */ }
        }
    }
    if (!imageDir) { imageDir = 'images'; }

    // Base64画像（貼り付け由来）をコードブロック外からのみ抽出
    const mdImgRegex = /!\[([^\]]*)\]\(data:(image\/[a-zA-Z+]+);base64,([A-Za-z0-9+/=\s]+)\)/g;
    // HTML画像正規表現: 属性順が異なっても拾える柔軟パターン
    // 例: <img ... src="data:image/...;base64,..." ... alt="..." ...>
    const htmlImgRegex = /<img[^>]*src="data:(image\/[a-zA-Z+]+);base64,([A-Za-z0-9+/=\s]+)"[^>]*alt="([^"]*)"[^>]*>/g;

    const mdBase64Candidates = [];
    const htmlBase64Candidates = [];
    const collectBase64Candidates = (safeMarkdown) => {
        let m;
        while ((m = mdImgRegex.exec(safeMarkdown)) !== null) {
            mdBase64Candidates.push({
                fullMatch: m[0],
                alt: m[1],
                mime: m[2],
                base64Data: m[3].replace(/\s/g, ''),
            });
        }
        while ((m = htmlImgRegex.exec(safeMarkdown)) !== null) {
            const widthMatch = m[0].match(/width="(\d+)"/);
            htmlBase64Candidates.push({
                fullMatch: m[0],
                mime: m[1],
                base64Data: m[2].replace(/\s/g, ''),
                alt: m[3],
                width: widthMatch ? widthMatch[1] : null,
            });
        }
        return safeMarkdown;
    };

    if (typeof transformOutsideCodeBlocks === 'function') {
        transformOutsideCodeBlocks(result, collectBase64Candidates, { protectInlineCode: true });
    } else {
        collectBase64Candidates(result);
    }

    if (mdBase64Candidates.length === 0 && htmlBase64Candidates.length === 0) {
        return result;
    }

    // 既存ファイルを走査して上書きを回避
    let imgCounter = 0;
    try {
        const dirPath = fileDir + '/' + imageDir;
        if (await exists(dirPath)) {
            const entries = await readDir(dirPath);
            for (const entry of entries) {
                const name = entry.name || '';
                const counterMatch = name.match(/_(\d{3})\.[a-zA-Z]+$/);
                if (counterMatch) {
                    const num = parseInt(counterMatch[1], 10);
                    if (num > imgCounter) imgCounter = num;
                }
            }
        }
    } catch (e) { /* 失敗時は0から開始 */ }
    const base64Replacements = [];

    for (const item of mdBase64Candidates) {
        imgCounter++;
        const ext = mimeToExt(item.mime);
        const fileName = generateImageFileName(item.alt, imgCounter, ext);
        try {
            await saveImageFile(fileDir, imageDir, fileName, item.base64Data);
            base64Replacements.push({
                original: item.fullMatch,
                replacement: '![' + item.alt + '](' + imageDir + '/' + fileName + ')',
            });
        } catch (err) { console.warn('Failed to save image:', fileName, err); }
    }

    for (const item of htmlBase64Candidates) {
        imgCounter++;
        const ext = mimeToExt(item.mime);
        const fileName = generateImageFileName(item.alt, imgCounter, ext);
        try {
            await saveImageFile(fileDir, imageDir, fileName, item.base64Data);
            const widthAttr = item.width ? ' width="' + item.width + '"' : '';
            base64Replacements.push({
                original: item.fullMatch,
                replacement: '<img src="' + imageDir + '/' + fileName + '" alt="' + item.alt + '"' + widthAttr + '>',
            });
        } catch (err) { console.warn('Failed to save image:', fileName, err); }
    }

    if (base64Replacements.length === 0) {
        return result;
    }

    const applyBase64Replacements = (safeMarkdown) => {
        let replaced = safeMarkdown;
        for (const r of base64Replacements) {
            replaced = replaced.replace(r.original, () => r.replacement);
        }
        return replaced;
    };

    return (typeof transformOutsideCodeBlocks === 'function')
        ? transformOutsideCodeBlocks(result, applyBase64Replacements, { protectInlineCode: true })
        : applyBase64Replacements(result);
}
