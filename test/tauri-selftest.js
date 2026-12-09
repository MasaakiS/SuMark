#!/usr/bin/env node

/**
 * SuMark 実 Tauri アプリ連携セルフテストランナー
 *
 * ビルド済みの実バイナリ（Windows: SuMark.exe / macOS: SuMark.app / Linux: SuMark）を
 * SUMARK_SELFTEST=1 付きで起動し、本物の WebView + Rust + Capabilities + CSP の
 * 連携動作を検証してレポートを出力する。
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const TIMEOUT_MS = Number(process.env.SUMARK_SELFTEST_TIMEOUT_MS || 45000);

// 1x1 赤 PNG
const SAMPLE_PNG_BASE64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function resolveBinaryPath() {
    if (process.env.SUMARK_BIN) {
        return path.resolve(process.env.SUMARK_BIN);
    }

    const platform = os.platform();
    let candidates = [];

    if (platform === 'win32') {
        candidates = [
            path.join(ROOT_DIR, 'src-tauri/target/x86_64-pc-windows-msvc/release/SuMark.exe'),
            path.join(ROOT_DIR, 'src-tauri/target/release/SuMark.exe'),
            path.join(ROOT_DIR, 'src-tauri/target/debug/SuMark.exe')
        ];
    } else if (platform === 'darwin') {
        candidates = [
            path.join(ROOT_DIR, 'src-tauri/target/aarch64-apple-darwin/release/bundle/macos/SuMark.app/Contents/MacOS/SuMark'),
            path.join(ROOT_DIR, 'src-tauri/target/release/bundle/macos/SuMark.app/Contents/MacOS/SuMark'),
            path.join(ROOT_DIR, 'src-tauri/target/aarch64-apple-darwin/release/SuMark'),
            path.join(ROOT_DIR, 'src-tauri/target/release/SuMark'),
            path.join(ROOT_DIR, 'src-tauri/target/debug/SuMark')
        ];
    } else {
        candidates = [
            path.join(ROOT_DIR, 'src-tauri/target/x86_64-unknown-linux-gnu/release/SuMark'),
            path.join(ROOT_DIR, 'src-tauri/target/release/SuMark'),
            path.join(ROOT_DIR, 'src-tauri/target/debug/SuMark')
        ];
    }

    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }

    console.error('❌ SuMark のビルド済みバイナリが見つかりません。探索候補:');
    for (const candidate of candidates) {
        console.error(`   - ${candidate}`);
    }
    console.error('💡 先に `npm run build` または `npx tauri build --no-bundle` を実行するか、環境変数 SUMARK_BIN でパスを指定してください。');
    process.exit(1);
}

function prepareWorkspace() {
    const baseDir = path.join(os.tmpdir(), `sumark-selftest-${Date.now()}-日本語 テスト`);
    const imagesDir = path.join(baseDir, 'images');
    fs.mkdirSync(imagesDir, { recursive: true });

    const initialFile = path.join(baseDir, 'initial テスト.md');
    fs.writeFileSync(
        initialFile,
        '# SuMark SelfTest Initial\n\n初期ファイル引数による起動テストです。\n',
        'utf8'
    );

    const samplePng = path.join(imagesDir, 'sample.png');
    fs.writeFileSync(samplePng, Buffer.from(SAMPLE_PNG_BASE64, 'base64'));

    const reportPath = path.join(baseDir, 'selftest-report.json');
    return { baseDir, initialFile, reportPath };
}

function cleanupWorkspace(baseDir) {
    try {
        fs.rmSync(baseDir, { recursive: true, force: true });
    } catch (err) {
        console.warn(`⚠️ 一時ディレクトリの削除に失敗しました: ${err.message}`);
    }
}

function main() {
    const binPath = resolveBinaryPath();
    const { baseDir, initialFile, reportPath } = prepareWorkspace();

    console.log('🧪 SuMark 実 Tauri 連携セルフテスト開始');
    console.log(`📦 バイナリ: ${binPath}`);
    console.log(`📁 作業フォルダ: ${baseDir}`);
    console.log(`⏱️ タイムアウト: ${TIMEOUT_MS}ms`);
    console.log('');

    const child = spawn(binPath, [initialFile], {
        env: {
            ...process.env,
            SUMARK_SELFTEST: '1',
            SUMARK_SELFTEST_REPORT: reportPath,
            SUMARK_SELFTEST_DIR: baseDir,
            SUMARK_SELFTEST_INITIAL_FILE: initialFile
        },
        stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdoutBuf = '';
    let stderrBuf = '';
    let timedOut = false;

    child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString();
    });

    const timer = setTimeout(() => {
        timedOut = true;
        console.error(`❌ タイムアウト (${TIMEOUT_MS}ms): セルフテストが完了しませんでした。`);
        try {
            child.kill('SIGTERM');
            setTimeout(() => {
                try {
                    child.kill('SIGKILL');
                } catch (_) {
                    // ignore
                }
            }, 3000);
        } catch (_) {
            // ignore
        }
    }, TIMEOUT_MS);

    child.on('error', (err) => {
        clearTimeout(timer);
        console.error(`❌ アプリ起動エラー: ${err.message}`);
        cleanupWorkspace(baseDir);
        process.exit(1);
    });

    child.on('close', (code, signal) => {
        clearTimeout(timer);

        let report = null;
        if (fs.existsSync(reportPath)) {
            try {
                const raw = fs.readFileSync(reportPath, 'utf8');
                report = JSON.parse(raw);

                if (process.env.SUMARK_SELFTEST_REPORT_OUT) {
                    const outPath = path.resolve(process.env.SUMARK_SELFTEST_REPORT_OUT);
                    fs.mkdirSync(path.dirname(outPath), { recursive: true });
                    fs.writeFileSync(outPath, raw, 'utf8');
                    console.log(`📝 レポートを保存しました: ${outPath}`);
                }
            } catch (parseErr) {
                console.error(`❌ レポート JSON の読み込みに失敗しました: ${parseErr.message}`);
            }
        }

        if (report && Array.isArray(report.results)) {
            console.log(`🖥️ Platform: ${report.platform}`);
            console.log(`🌐 UserAgent: ${report.userAgent}`);
            console.log('');
            for (const item of report.results) {
                const icon = item.passed ? '✅' : '❌';
                console.log(`${icon} [${item.durationMs}ms] ${item.name}: ${item.detail}`);
            }
            console.log('');
            console.log(
                `📊 結果: ${report.passedCount}/${report.totalCount} 件パス (失敗: ${report.failedCount})`
            );
        } else {
            console.error('❌ セルフテストレポートが生成されませんでした。');
            if (stdoutBuf.trim()) {
                console.error('--- stdout ---\n' + stdoutBuf.trim());
            }
            if (stderrBuf.trim()) {
                console.error('--- stderr ---\n' + stderrBuf.trim());
            }
        }

        cleanupWorkspace(baseDir);

        if (timedOut) {
            process.exit(1);
        }
        if (signal) {
            console.error(`❌ アプリがシグナル ${signal} で終了しました。`);
            process.exit(1);
        }
        if (!report || !report.passed || code !== 0) {
            console.error(`❌ セルフテスト失敗 (終了コード: ${code})`);
            process.exit(1);
        }

        console.log('🎉 すべての実 Tauri 連携セルフテストに合格しました！');
        process.exit(0);
    });
}

main();
