/**
 * SuMark テーマ管理モジュール (themeManager.js)
 *
 * ライト / ダーク / システム連動 の3モードを切り替え、
 * 設定を永続化（AppLocalData / localStorage）する。
 * グローバルスコープで動作（ESM未対応）
 * main.js より前に読み込むこと
 */

const THEME_STORAGE_KEY = 'sumark_theme_mode_v1';
const THEME_DATA_PATH = 'theme-settings.json';
const THEME_MODES = ['light', 'dark', 'system'];

let currentThemeMode = 'light';
let themeMediaQuery = null;

/**
 * モード名を正規化
 */
function normalizeThemeMode(mode) {
    return THEME_MODES.includes(mode) ? mode : 'light';
}

/**
 * システム連動を含む実効テーマ（light / dark）を解決
 */
function resolveEffectiveTheme(mode) {
    const normalized = normalizeThemeMode(mode);
    if (normalized === 'system') {
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return 'light';
    }
    return normalized;
}

/**
 * テーマ切替ボタンの表示を更新
 */
function updateThemeButtonUI() {
    const btn = document.getElementById('themeBtn');
    if (!btn) return;

    const labels = {
        light:  { icon: '☀️', text: 'ライト',   title: 'テーマ: ライト（クリックでダークへ切替）' },
        dark:   { icon: '🌙', text: 'ダーク',   title: 'テーマ: ダーク（クリックでシステム連動へ切替）' },
        system: { icon: '💻', text: '自動',     title: 'テーマ: システム連動（クリックでライトへ切替）' },
    };
    const info = labels[currentThemeMode] || labels.light;
    btn.title = info.title;
    btn.setAttribute('data-theme-mode', currentThemeMode);
    btn.innerHTML = `<span class="theme-btn-icon">${info.icon}</span>`;
}

/**
 * テーマを DOM へ適用
 */
function applyThemeMode(mode, persist = true) {
    currentThemeMode = normalizeThemeMode(mode);
    const effective = resolveEffectiveTheme(currentThemeMode);

    document.documentElement.setAttribute('data-theme-mode', currentThemeMode);
    document.documentElement.setAttribute('data-theme', effective);
    updateThemeButtonUI();

    if (persist) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(THEME_STORAGE_KEY, currentThemeMode);
            }
        } catch (_) { /* ignore */ }

        if (window.__TAURI__ && typeof invoke === 'function') {
            invoke('write_app_data_file', {
                relPath: THEME_DATA_PATH,
                content: JSON.stringify({ mode: currentThemeMode }),
            }).catch(err => console.warn('[Theme] 設定保存に失敗:', err));
        }
    }

    return effective;
}

/**
 * テーマをサイクル切替（light → dark → system → light）
 */
function cycleThemeMode() {
    const idx = THEME_MODES.indexOf(currentThemeMode);
    const nextMode = THEME_MODES[(idx + 1) % THEME_MODES.length];
    applyThemeMode(nextMode, true);
}

/**
 * 現在のテーマモードと実効テーマを取得
 */
function getThemeState() {
    return {
        mode: currentThemeMode,
        effective: resolveEffectiveTheme(currentThemeMode),
    };
}

/**
 * テーマ管理の初期化
 */
async function initThemeManager() {
    // まず localStorage から即時適用（チラつき防止）
    let initialMode = 'light';
    try {
        if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem(THEME_STORAGE_KEY);
            if (saved) initialMode = normalizeThemeMode(saved);
        }
    } catch (_) { /* ignore */ }

    applyThemeMode(initialMode, false);

    // OS テーマ変更の監視
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        themeMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const onSystemThemeChange = () => {
            if (currentThemeMode === 'system') {
                applyThemeMode('system', false);
            }
        };
        if (typeof themeMediaQuery.addEventListener === 'function') {
            themeMediaQuery.addEventListener('change', onSystemThemeChange);
        } else if (typeof themeMediaQuery.addListener === 'function') {
            themeMediaQuery.addListener(onSystemThemeChange);
        }
    }

    // Tauri 環境では AppLocalData の設定も読み込む
    if (window.__TAURI__ && typeof invoke === 'function') {
        try {
            const raw = await invoke('read_app_data_file', { relPath: THEME_DATA_PATH });
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.mode) {
                    applyThemeMode(parsed.mode, false);
                }
            }
        } catch (err) {
            console.warn('[Theme] 設定読み込みに失敗:', err);
        }
    }
}

// グローバル公開
if (typeof window !== 'undefined') {
    window.initThemeManager = initThemeManager;
    window.applyThemeMode = applyThemeMode;
    window.cycleThemeMode = cycleThemeMode;
    window.getThemeState = getThemeState;
}
