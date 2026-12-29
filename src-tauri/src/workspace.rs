use serde::{Deserialize, Serialize};
use std::{
    collections::hash_map::DefaultHasher,
    fs::{self, File},
    hash::{Hash, Hasher},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const DATA_FILE: &str = "workspace.json";
const MAX_BYTES: u64 = 64 * 1024 * 1024;
const TEMP_PREFIX: &str = ".ordina-write-";

#[derive(Default)]
pub struct WorkspaceRuntime {
    gate: Mutex<()>,
    candidate: Mutex<Option<PathBuf>>,
}

#[derive(Deserialize, Serialize)]
#[serde(default)]
struct Config {
    path: Option<PathBuf>,
    backup_path: Option<PathBuf>,
    backup_enabled: bool,
    backup_interval_hours: u32,
    backup_retention: usize,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            path: None,
            backup_path: None,
            backup_enabled: false,
            backup_interval_hours: 24,
            backup_retention: 10,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    path: PathBuf,
    bytes: u64,
    backup_path: PathBuf,
    backup_enabled: bool,
    backup_interval_hours: u32,
    backup_retention: usize,
    last_backup: Option<u64>,
}

#[derive(Serialize)]
pub struct BackupEntry {
    name: String,
    timestamp: u64,
    bytes: u64,
}

#[derive(Serialize)]
pub struct WorkspaceCandidate {
    path: PathBuf,
    raw: Option<String>,
}

fn err(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn config_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(err)?
        .join("workspace-location.json"))
}

fn read_config(app: &AppHandle) -> Result<Config, String> {
    match fs::read(config_file(app)?) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(err),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Config::default()),
        Err(error) => Err(err(error)),
    }
}

fn write_config(app: &AppHandle, config: &Config) -> Result<(), String> {
    let path = config_file(app)?;
    fs::create_dir_all(path.parent().ok_or("Invalid config location")?).map_err(err)?;
    atomic_write(&path, &serde_json::to_vec(config).map_err(err)?)
}

fn workspace_dir(app: &AppHandle, config: &Config) -> Result<PathBuf, String> {
    if let Some(path) = &config.path {
        if !path.is_dir() {
            return Err("The selected workspace folder is unavailable.".into());
        }
        return Ok(path.clone());
    }
    let path = app.path().app_data_dir().map_err(err)?.join("workspace");
    fs::create_dir_all(&path).map_err(err)?;
    path.canonicalize().map_err(err)
}

fn backup_dir(app: &AppHandle, config: &Config) -> Result<PathBuf, String> {
    match &config.backup_path {
        Some(path) if path.is_dir() => Ok(path.clone()),
        Some(_) => Err("The selected backup folder is unavailable.".into()),
        None => Ok(app.path().app_data_dir().map_err(err)?.join("backups")),
    }
}

fn data_metadata(path: &Path) -> Result<Option<fs::Metadata>, String> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_file() => Ok(Some(metadata)),
        Ok(_) => Err("Expected a regular workspace file.".into()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(err(error)),
    }
}

fn read_data(path: &Path) -> Result<Option<String>, String> {
    if data_metadata(path)?.is_none() {
        return Ok(None);
    }
    let mut raw = String::new();
    File::open(path)
        .map_err(err)?
        .take(MAX_BYTES + 1)
        .read_to_string(&mut raw)
        .map_err(err)?;
    if raw.len() as u64 > MAX_BYTES {
        return Err("Workspace exceeds the 64 MB file limit.".into());
    }
    Ok(Some(raw))
}

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut temp = tempfile::Builder::new()
        .prefix(TEMP_PREFIX)
        .rand_bytes(6)
        .tempfile_in(path.parent().ok_or("Invalid output location")?)
        .map_err(err)?;
    temp.write_all(bytes).map_err(err)?;
    temp.as_file().sync_all().map_err(err)?;
    temp.persist(path).map_err(err)?;
    Ok(())
}

fn clear_stale_writes(folder: &Path, now: SystemTime) -> Result<(), String> {
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(err(error)),
    };
    for entry in entries {
        let entry = entry.map_err(err)?;
        let name = entry.file_name();
        if !name
            .to_string_lossy()
            .strip_prefix(TEMP_PREFIX)
            .is_some_and(|suffix| {
                suffix.len() == 6 && suffix.bytes().all(|byte| byte.is_ascii_alphanumeric())
            })
            || !entry.file_type().map_err(err)?.is_file()
        {
            continue;
        }
        let modified = entry.metadata().map_err(err)?.modified().map_err(err)?;
        // A recent temporary file may belong to another running instance.
        if now.duration_since(modified).unwrap_or_default() >= Duration::from_secs(86_400) {
            fs::remove_file(entry.path()).map_err(err)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn clear_workspace_temporary_files(
    app: AppHandle,
    state: State<WorkspaceRuntime>,
) -> Result<(), String> {
    let _gate = state.gate.lock().map_err(err)?;
    let config = read_config(&app)?;
    let config_path = config_file(&app)?;
    let workspace = workspace_dir(&app, &config)?;
    let now = SystemTime::now();
    clear_stale_writes(&workspace, now)?;
    if let Some(folder) = config_path.parent() {
        clear_stale_writes(folder, now)?;
    }
    if let Ok(folder) = backup_dir(&app, &config) {
        clear_stale_writes(&folder, now)?;
    }
    Ok(())
}

fn validate_data(raw: &str) -> Result<(), String> {
    if raw.len() as u64 > MAX_BYTES {
        return Err("Workspace exceeds the 64 MB file limit.".into());
    }
    let value: serde_json::Value = serde_json::from_str(raw).map_err(err)?;
    if !value.get("tasks").is_some_and(serde_json::Value::is_array) {
        return Err("Invalid workspace file.".into());
    }
    Ok(())
}

fn write_data(path: &Path, raw: &str) -> Result<(), String> {
    validate_data(raw)?;
    data_metadata(path)?;
    atomic_write(path, raw.as_bytes())
}

fn backup_prefix(workspace: &Path) -> String {
    let mut hash = DefaultHasher::new();
    workspace.hash(&mut hash);
    format!("ordina-{:016x}-", hash.finish())
}

fn backups(folder: &Path, workspace: &Path) -> Result<Vec<BackupEntry>, String> {
    let prefix = backup_prefix(workspace);
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(err(error)),
    };
    let mut result = Vec::new();
    for entry in entries {
        let entry = entry.map_err(err)?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let Some(timestamp) = name
            .strip_prefix(&prefix)
            .and_then(|name| name.strip_suffix(".json"))
            .and_then(|name| name.parse().ok())
        else {
            continue;
        };
        if entry.file_type().map_err(err)?.is_file() {
            result.push(BackupEntry {
                name: name.into(),
                timestamp,
                bytes: entry.metadata().map_err(err)?.len(),
            });
        }
    }
    result.sort_by_key(|entry| std::cmp::Reverse(entry.timestamp));
    Ok(result)
}

fn now_millis() -> Result<u64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(err)?
        .as_millis()
        .try_into()
        .map_err(err)
}

fn make_backup(
    app: &AppHandle,
    config: &Config,
    workspace: &Path,
    automatic: bool,
) -> Result<(), String> {
    if automatic && !config.backup_enabled {
        return Ok(());
    }
    let folder = backup_dir(app, config)?;
    let existing = backups(&folder, workspace)?;
    let now = now_millis()?;
    if automatic
        && existing.first().is_some_and(|last| {
            now.saturating_sub(last.timestamp) < u64::from(config.backup_interval_hours) * 3_600_000
        })
    {
        return Ok(());
    }
    let Some(raw) = read_data(&workspace.join(DATA_FILE))? else {
        return Ok(());
    };
    fs::create_dir_all(&folder).map_err(err)?;
    let stamp = existing
        .first()
        .map_or(now, |last| now.max(last.timestamp.saturating_add(1)));
    atomic_write(
        &folder.join(format!("{}{stamp}.json", backup_prefix(workspace))),
        raw.as_bytes(),
    )?;
    for old in existing
        .iter()
        .skip(config.backup_retention.saturating_sub(1))
    {
        fs::remove_file(folder.join(&old.name)).map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
pub fn read_workspace(app: AppHandle) -> Result<Option<String>, String> {
    read_data(&workspace_dir(&app, &read_config(&app)?)?.join(DATA_FILE))
}

#[tauri::command]
pub fn write_workspace(
    app: AppHandle,
    state: State<WorkspaceRuntime>,
    raw: String,
) -> Result<(), String> {
    let _gate = state.gate.lock().map_err(err)?;
    write_data(
        &workspace_dir(&app, &read_config(&app)?)?.join(DATA_FILE),
        &raw,
    )?;
    crate::calendar_reminders::update(&app, Some(&raw));
    Ok(())
}

#[tauri::command]
pub fn replace_workspace(
    app: AppHandle,
    state: State<WorkspaceRuntime>,
    raw: String,
) -> Result<(), String> {
    validate_data(&raw)?;
    let _gate = state.gate.lock().map_err(err)?;
    let config = read_config(&app)?;
    let dir = workspace_dir(&app, &config)?;
    make_backup(&app, &config, &dir, false)?;
    atomic_write(&dir.join(DATA_FILE), raw.as_bytes())?;
    crate::calendar_reminders::update(&app, Some(&raw));
    Ok(())
}

#[tauri::command]
pub async fn choose_workspace_folder(
    app: AppHandle,
    state: State<'_, WorkspaceRuntime>,
) -> Result<Option<WorkspaceCandidate>, String> {
    let Some(folder) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let path = folder
        .into_path()
        .map_err(err)?
        .canonicalize()
        .map_err(err)?;
    let raw = read_data(&path.join(DATA_FILE))?;
    *state.candidate.lock().map_err(err)? = Some(path.clone());
    Ok(Some(WorkspaceCandidate { path, raw }))
}

#[tauri::command]
pub fn activate_workspace(
    app: AppHandle,
    state: State<WorkspaceRuntime>,
    empty: String,
) -> Result<(), String> {
    let _gate = state.gate.lock().map_err(err)?;
    let dir = state
        .candidate
        .lock()
        .map_err(err)?
        .take()
        .ok_or("Choose a workspace folder first.")?;
    let target = dir.join(DATA_FILE);
    let raw = match read_data(&target)? {
        Some(raw) => raw,
        None => {
            write_data(&target, &empty)?;
            empty
        }
    };
    let mut config = read_config(&app)?;
    config.path = Some(dir);
    write_config(&app, &config)?;
    crate::calendar_reminders::update(&app, Some(&raw));
    Ok(())
}

#[tauri::command]
pub fn workspace_info(app: AppHandle) -> Result<WorkspaceInfo, String> {
    let config = read_config(&app)?;
    let path = workspace_dir(&app, &config)?;
    let backup_path = match &config.backup_path {
        Some(path) => path.clone(),
        None => backup_dir(&app, &config)?,
    };
    Ok(WorkspaceInfo {
        bytes: data_metadata(&path.join(DATA_FILE))?.map_or(0, |metadata| metadata.len()),
        last_backup: backups(&backup_path, &path)
            .ok()
            .and_then(|entries| entries.first().map(|entry| entry.timestamp)),
        path,
        backup_path,
        backup_enabled: config.backup_enabled,
        backup_interval_hours: config.backup_interval_hours,
        backup_retention: config.backup_retention,
    })
}

#[tauri::command]
pub fn open_workspace_folder(app: AppHandle) -> Result<(), String> {
    let path = workspace_dir(&app, &read_config(&app)?)?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(err)
}

#[tauri::command]
pub async fn choose_backup_folder(
    app: AppHandle,
    state: State<'_, WorkspaceRuntime>,
) -> Result<(), String> {
    let Some(folder) = app.dialog().file().blocking_pick_folder() else {
        return Ok(());
    };
    let _gate = state.gate.lock().map_err(err)?;
    let mut config = read_config(&app)?;
    config.backup_path = Some(
        folder
            .into_path()
            .map_err(err)?
            .canonicalize()
            .map_err(err)?,
    );
    write_config(&app, &config)
}

#[tauri::command]
pub fn update_backup_settings(
    app: AppHandle,
    state: State<WorkspaceRuntime>,
    enabled: bool,
    interval_hours: u32,
    retention: usize,
) -> Result<(), String> {
    if !(1..=720).contains(&interval_hours) || !(1..=100).contains(&retention) {
        return Err("Invalid backup frequency or retention.".into());
    }
    let _gate = state.gate.lock().map_err(err)?;
    let mut config = read_config(&app)?;
    config.backup_enabled = enabled;
    config.backup_interval_hours = interval_hours;
    config.backup_retention = retention;
    write_config(&app, &config)
}

#[tauri::command]
pub fn backup_workspace(
    app: AppHandle,
    state: State<WorkspaceRuntime>,
    automatic: bool,
) -> Result<(), String> {
    let _gate = state.gate.lock().map_err(err)?;
    let config = read_config(&app)?;
    make_backup(&app, &config, &workspace_dir(&app, &config)?, automatic)
}

#[tauri::command]
pub fn list_workspace_backups(app: AppHandle) -> Result<Vec<BackupEntry>, String> {
    let config = read_config(&app)?;
    backups(&backup_dir(&app, &config)?, &workspace_dir(&app, &config)?)
}

#[tauri::command]
pub fn read_workspace_backup(app: AppHandle, name: String) -> Result<String, String> {
    let config = read_config(&app)?;
    let folder = backup_dir(&app, &config)?;
    if !backups(&folder, &workspace_dir(&app, &config)?)?
        .iter()
        .any(|entry| entry.name == name)
    {
        return Err("Backup not found in this workspace.".into());
    }
    read_data(&folder.join(name))?.ok_or_else(|| "Backup no longer exists.".into())
}

#[tauri::command]
pub async fn save_text_export(app: AppHandle, raw: String, kind: String) -> Result<bool, String> {
    if raw.len() as u64 > MAX_BYTES {
        return Err("Export exceeds the 64 MB file limit.".into());
    }
    let (file, label, extension) = match kind.as_str() {
        "workspace" => ("ordina-workspace.json", "Ordina workspace", "json"),
        "bookmarks" => ("ordina-bookmarks.html", "Browser bookmarks", "html"),
        _ => return Err("Unknown export type.".into()),
    };
    let Some(target) = app
        .dialog()
        .file()
        .set_file_name(file)
        .add_filter(label, &[extension])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = target.into_path().map_err(err)?;
    if path.file_name().is_some_and(|name| name == DATA_FILE)
        && path
            .parent()
            .and_then(|folder| folder.canonicalize().ok())
            .is_some_and(|folder| {
                read_config(&app)
                    .and_then(|config| workspace_dir(&app, &config))
                    .is_ok_and(|workspace| workspace == folder)
            })
    {
        return Err("Choose an export location other than the active workspace file.".into());
    }
    data_metadata(&path)?;
    atomic_write(&path, raw.as_bytes())?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleaning_stale_writes_keeps_existing_data_and_recent_writes() {
        let directory = tempfile::tempdir().unwrap();
        let folder = directory.path();
        let temp = folder.join(format!("{TEMP_PREFIX}stale1"));
        let data = folder.join(DATA_FILE);
        fs::write(&temp, b"unfinished").unwrap();
        fs::write(&data, b"workspace").unwrap();
        let now = SystemTime::now();
        clear_stale_writes(folder, now).unwrap();
        assert!(temp.exists());
        clear_stale_writes(folder, now + Duration::from_secs(86_401)).unwrap();
        assert!(!temp.exists());
        assert_eq!(fs::read(&data).unwrap(), b"workspace");
    }

    #[test]
    fn invalid_replacement_keeps_the_last_workspace() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join(DATA_FILE);
        assert_eq!(read_data(&path).unwrap(), None);
        write_data(&path, r#"{"tasks":[{"id":"original"}]}"#).unwrap();
        assert!(write_data(&path, r#"{"tasks":{}}"#).is_err());
        assert_eq!(
            read_data(&path).unwrap().as_deref(),
            Some(r#"{"tasks":[{"id":"original"}]}"#)
        );
        write_data(&path, r#"{"tasks":[]}"#).unwrap();
        assert_eq!(
            read_data(&path).unwrap().as_deref(),
            Some(r#"{"tasks":[]}"#)
        );
    }

    #[test]
    fn backup_listing_only_includes_the_current_workspace_and_sorts_newest_first() {
        let directory = tempfile::tempdir().unwrap();
        let home = directory.path();
        let first = home.join("first");
        let second = home.join("second");
        for (workspace, date) in [(&first, 300), (&second, 400), (&first, 200)] {
            fs::write(
                home.join(format!("{}{date}.json", backup_prefix(workspace))),
                r#"{"tasks":[]}"#,
            )
            .unwrap();
        }
        fs::create_dir(home.join(format!("{}900.json", backup_prefix(&first)))).unwrap();
        let entries = backups(home, &first).unwrap();
        assert_eq!(
            entries
                .iter()
                .map(|entry| entry.timestamp)
                .collect::<Vec<_>>(),
            [300, 200]
        );
    }
}
