// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use arboard::{Clipboard, ImageData};
use base64::Engine;
use chrono::{Datelike, Local, Timelike};
use std::borrow::Cow;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{Emitter, Manager};

/// Files passed via command-line arguments (e.g. drag-onto-icon, "Open with")
struct InitialFiles(Mutex<Vec<String>>);

/// Configuration passed via environment variables when running automated self-tests
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SelfTestConfig {
    enabled: bool,
    report_path: String,
    work_dir: String,
    initial_file: Option<String>,
}

static CLOSE_ALLOWED: AtomicBool = AtomicBool::new(false);

// 現在の日付を返すコマンド
#[tauri::command]
fn get_current_date() -> String {
    let now = Local::now();
    format!("{:04}-{:02}-{:02}", now.year(), now.month(), now.day())
}

// 現在の日時を返すコマンド
#[tauri::command]
fn get_current_datetime() -> String {
    let now = Local::now();
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
        now.year(),
        now.month(),
        now.day(),
        now.hour(),
        now.minute(),
        now.second()
    )
}

// 現在の時刻を返すコマンド
#[tauri::command]
fn get_current_time() -> String {
    let now = Local::now();
    format!("{:02}:{:02}:{:02}", now.hour(), now.minute(), now.second())
}

#[tauri::command]
fn copy_image_to_clipboard(image_data: String) -> Result<(), String> {
    // Decode base64 PNG data
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(&image_data)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    // Decode PNG to RGBA pixels
    let img = image::load_from_memory_with_format(&png_bytes, image::ImageFormat::Png)
        .map_err(|e| format!("PNG decode error: {}", e))?;
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();
    let pixels = rgba.into_raw();

    // Copy to clipboard
    let mut clipboard = Clipboard::new().map_err(|e| format!("Clipboard init error: {}", e))?;
    clipboard
        .set_image(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Owned(pixels),
        })
        .map_err(|e| format!("Clipboard set image error: {}", e))?;

    Ok(())
}

#[tauri::command]
fn open_in_browser(path: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/c", "start", "", &path])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Returns file paths passed as command-line arguments and clears the internal list.
/// The frontend calls this once after initialization to open any files the OS requested.
#[tauri::command]
fn get_initial_files(state: tauri::State<InitialFiles>) -> Vec<String> {
    let mut files = state.0.lock().unwrap();
    let result = files.clone();
    files.clear();
    result
}

#[tauri::command]
fn allow_close() {
    CLOSE_ALLOWED.store(true, Ordering::SeqCst);
}

#[tauri::command]
fn exit_app(app_handle: tauri::AppHandle) {
    app_handle.exit(0);
}

/// AppLocalData 配下の安全なパスを解決する（パストラバーサル防止）
fn resolve_app_data_path(
    app_handle: &tauri::AppHandle,
    rel_path: &str,
) -> Result<std::path::PathBuf, String> {
    let base_dir = app_handle
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Failed to resolve app_local_data_dir: {}", e))?;

    let rel = std::path::Path::new(rel_path);
    if rel.is_absolute() {
        return Err("Absolute path is not allowed".to_string());
    }
    for comp in rel.components() {
        match comp {
            std::path::Component::ParentDir
            | std::path::Component::RootDir
            | std::path::Component::Prefix(_) => {
                return Err("Invalid relative path".to_string());
            }
            _ => {}
        }
    }

    Ok(base_dir.join(rel))
}

/// AppLocalData 配下のテキストファイルを読み込む（存在しない場合は None）
#[tauri::command]
fn read_app_data_file(
    app_handle: tauri::AppHandle,
    rel_path: String,
) -> Result<Option<String>, String> {
    let path = resolve_app_data_path(&app_handle, &rel_path)?;
    if !path.exists() {
        return Ok(None);
    }
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read app data file: {}", e))?;
    Ok(Some(content))
}

/// AppLocalData 配下のテキストファイルを安全に書き込む（一時ファイル経由でアトミック置換）
#[tauri::command]
fn write_app_data_file(
    app_handle: tauri::AppHandle,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    let path = resolve_app_data_path(&app_handle, &rel_path)?;
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create app data directory: {}", e))?;
        }
    }

    let tmp_name = format!(
        "{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("data")
    );
    let tmp_path = path.with_file_name(tmp_name);
    std::fs::write(&tmp_path, content.as_bytes())
        .map_err(|e| format!("Failed to write temp app data file: {}", e))?;

    if let Err(_) = std::fs::rename(&tmp_path, &path) {
        // Windows 等で既存ファイルへの上書き rename が失敗する場合のフォールバック
        if path.exists() {
            let _ = std::fs::remove_file(&path);
        }
        if let Err(e) = std::fs::rename(&tmp_path, &path) {
            let _ = std::fs::remove_file(&tmp_path);
            return Err(format!("Failed to replace app data file: {}", e));
        }
    }

    Ok(())
}

/// AppLocalData 配下のファイルを削除する（存在しない場合は成功扱い）
#[tauri::command]
fn delete_app_data_file(
    app_handle: tauri::AppHandle,
    rel_path: String,
) -> Result<(), String> {
    let path = resolve_app_data_path(&app_handle, &rel_path)?;
    if !path.exists() {
        return Ok(());
    }
    std::fs::remove_file(&path)
        .map_err(|e| format!("Failed to delete app data file: {}", e))?;
    Ok(())
}

/// 画像読み込みコマンドの戻り値（UNC / ネットワーク共有 / フォールバック用）
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ReadImageResult {
    ok: bool,
    mime_type: Option<String>,
    base64: Option<String>,
    error_code: Option<String>,
    error_message: Option<String>,
}

fn detect_image_mime(path: &std::path::Path, bytes: &[u8]) -> &'static str {
    // 拡張子から判定
    if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
        match ext.to_ascii_lowercase().as_str() {
            "png" => return "image/png",
            "jpg" | "jpeg" => return "image/jpeg",
            "gif" => return "image/gif",
            "webp" => return "image/webp",
            "svg" => return "image/svg+xml",
            "bmp" => return "image/bmp",
            "ico" => return "image/x-icon",
            "avif" => return "image/avif",
            "tif" | "tiff" => return "image/tiff",
            _ => {}
        }
    }
    // マジックバイトによるフォールバック判定
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        "image/png"
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        "image/jpeg"
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "image/gif"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else if bytes.starts_with(b"BM") {
        "image/bmp"
    } else {
        "application/octet-stream"
    }
}

fn classify_io_error(err: &std::io::Error) -> &'static str {
    use std::io::ErrorKind;
    match err.kind() {
        ErrorKind::NotFound => "not_found",
        ErrorKind::PermissionDenied => "permission_denied",
        ErrorKind::ConnectionRefused
        | ErrorKind::ConnectionReset
        | ErrorKind::ConnectionAborted
        | ErrorKind::NotConnected
        | ErrorKind::TimedOut => "network_error",
        _ => {
            #[cfg(target_os = "windows")]
            if let Some(code) = err.raw_os_error() {
                // Windows エラーコード:
                // 5: ACCESS_DENIED, 86: INVALID_PASSWORD, 1326: LOGON_FAILURE
                // 53: BAD_NETPATH, 64: NETNAME_DELETED, 67: BAD_NET_NAME, 1219: SESSION_CREDENTIAL_CONFLICT
                return match code {
                    5 | 86 | 1326 => "permission_denied",
                    53 | 64 | 67 | 1203 | 1219 | 1222 | 1231 => "network_error",
                    _ => "io_error",
                };
            }
            "io_error"
        }
    }
}

fn normalize_os_path_for_fs(raw_path: &str) -> String {
    let trimmed = raw_path.trim();
    #[cfg(target_os = "windows")]
    {
        // //server/share/... → \\server\share\..., C:/foo/bar → C:\foo\bar
        return trimmed.replace('/', "\\");
    }
    #[cfg(not(target_os = "windows"))]
    {
        trimmed.to_string()
    }
}

/// ローカル/UNCネットワーク共有の画像ファイルを読み込み Base64 + MIME タイプを返す。
/// assetProtocol で 403 / 失敗した際のフォールバックとして使用する。
#[tauri::command]
fn read_image_file(path: String) -> ReadImageResult {
    const MAX_IMAGE_BYTES: u64 = 50 * 1024 * 1024; // 50MB 上限

    let os_path_str = normalize_os_path_for_fs(&path);
    if os_path_str.is_empty() {
        return ReadImageResult {
            ok: false,
            mime_type: None,
            base64: None,
            error_code: Some("invalid_path".to_string()),
            error_message: Some("画像パスが空です".to_string()),
        };
    }

    let p = std::path::Path::new(&os_path_str);
    match std::fs::metadata(p) {
        Ok(meta) => {
            if !meta.is_file() {
                return ReadImageResult {
                    ok: false,
                    mime_type: None,
                    base64: None,
                    error_code: Some("not_found".to_string()),
                    error_message: Some("指定パスはファイルではありません".to_string()),
                };
            }
            if meta.len() > MAX_IMAGE_BYTES {
                return ReadImageResult {
                    ok: false,
                    mime_type: None,
                    base64: None,
                    error_code: Some("too_large".to_string()),
                    error_message: Some("画像ファイルサイズが上限（50MB）を超えています".to_string()),
                };
            }
        }
        Err(err) => {
            return ReadImageResult {
                ok: false,
                mime_type: None,
                base64: None,
                error_code: Some(classify_io_error(&err).to_string()),
                error_message: Some(err.to_string()),
            };
        }
    }

    match std::fs::read(p) {
        Ok(bytes) => {
            let mime = detect_image_mime(p, &bytes);
            let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
            ReadImageResult {
                ok: true,
                mime_type: Some(mime.to_string()),
                base64: Some(b64),
                error_code: None,
                error_message: None,
            }
        }
        Err(err) => ReadImageResult {
            ok: false,
            mime_type: None,
            base64: None,
            error_code: Some(classify_io_error(&err).to_string()),
            error_message: Some(err.to_string()),
        },
    }
}

/// 指定ファイルの最終更新時刻（UNIX エポックからのミリ秒）を返す。
/// ファイルが存在しない場合は None を返す。
#[tauri::command]
fn get_file_mtime(path: String) -> Result<Option<u64>, String> {
    let p = std::path::Path::new(&path);
    if !p.exists() {
        return Ok(None);
    }
    let metadata = std::fs::metadata(p)
        .map_err(|e| format!("Failed to read file metadata: {}", e))?;
    let modified = metadata
        .modified()
        .map_err(|e| format!("Failed to read modified time: {}", e))?;
    let duration = modified
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    Ok(Some(duration.as_millis() as u64))
}

/// Returns self-test configuration only when SUMARK_SELFTEST=1 is set.
#[tauri::command]
fn get_selftest_config() -> Option<SelfTestConfig> {
    if std::env::var("SUMARK_SELFTEST").ok().as_deref() != Some("1") {
        return None;
    }

    let report_path = std::env::var("SUMARK_SELFTEST_REPORT").unwrap_or_default();
    let work_dir = std::env::var("SUMARK_SELFTEST_DIR").unwrap_or_default();
    let initial_file = std::env::var("SUMARK_SELFTEST_INITIAL_FILE")
        .ok()
        .filter(|s| !s.is_empty());

    Some(SelfTestConfig {
        enabled: true,
        report_path,
        work_dir,
        initial_file,
    })
}

/// Writes the JSON self-test report and terminates the app with the given exit code.
/// Only active when SUMARK_SELFTEST=1 is set.
#[tauri::command]
fn finish_selftest(
    app_handle: tauri::AppHandle,
    report_json: String,
    exit_code: i32,
) -> Result<(), String> {
    if std::env::var("SUMARK_SELFTEST").ok().as_deref() != Some("1") {
        return Err("Self-test mode is not enabled".to_string());
    }

    let report_path = std::env::var("SUMARK_SELFTEST_REPORT")
        .map_err(|_| "SUMARK_SELFTEST_REPORT is not set".to_string())?;
    let path = std::path::Path::new(&report_path);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create report directory: {}", e))?;
        }
    }
    std::fs::write(path, report_json)
        .map_err(|e| format!("Failed to write self-test report: {}", e))?;

    CLOSE_ALLOWED.store(true, Ordering::SeqCst);
    app_handle.exit(exit_code);
    Ok(())
}

fn main() {
    // Collect file paths from command-line arguments (skip argv[0] = program name,
    // and any flags starting with '-').  These are opened by the frontend after init.
    let file_args: Vec<String> = std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .collect();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(InitialFiles(Mutex::new(file_args)))
        .invoke_handler(tauri::generate_handler![
            get_current_date,
            get_current_datetime,
            get_current_time,
            open_in_browser,
            copy_image_to_clipboard,
            allow_close,
            exit_app,
            get_initial_files,
            read_app_data_file,
            write_app_data_file,
            delete_app_data_file,
            get_file_mtime,
            read_image_file,
            get_selftest_config,
            finish_selftest
        ])
        .on_window_event(|window, event| {
            // アプリXボタン: 常に防いで JS に委譲
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if CLOSE_ALLOWED.load(Ordering::SeqCst) {
                    return;
                }
                api.prevent_close();
                let _ = window.app_handle().emit("app-close-requested", ());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // Cmd+Q など OS 経由のアプリ終了: 常に防いで JS に委譲
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if CLOSE_ALLOWED.load(Ordering::SeqCst) {
                    return;
                }
                api.prevent_exit();
                let _ = app_handle.emit("app-close-requested", ());
            }
        });
}
