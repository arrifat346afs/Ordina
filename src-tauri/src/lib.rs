mod assistant;
mod bookmark_metadata;
mod chatgpt;
mod workspace;

use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_notification::{NotificationExt, PermissionState};

#[tauri::command]
fn request_calendar_notifications(app: AppHandle) -> Result<bool, String> {
    app.notification()
        .request_permission()
        .map(|permission| matches!(permission, PermissionState::Granted))
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn notify_calendar_reminder(app: AppHandle, title: String, body: String) -> Result<(), String> {
    if !matches!(
        app.notification()
            .permission_state()
            .map_err(|error| error.to_string())?,
        PermissionState::Granted
    ) {
        return Err("Calendar notifications are not permitted.".into());
    }
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn close_workspace_window(
    app: AppHandle,
    window: WebviewWindow,
    unsaved: bool,
) -> Result<(), String> {
    if !unsaved
        || app
            .dialog()
            .message("Some changes could not be written to disk. Close anyway?")
            .title("Unsaved workspace changes")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancel)
            .blocking_show()
    {
        window.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(workspace::WorkspaceRuntime::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            workspace::read_workspace,
            workspace::write_workspace,
            workspace::replace_workspace,
            workspace::choose_workspace_folder,
            workspace::activate_workspace,
            workspace::workspace_info,
            workspace::open_workspace_folder,
            workspace::choose_backup_folder,
            workspace::update_backup_settings,
            workspace::backup_workspace,
            workspace::list_workspace_backups,
            workspace::read_workspace_backup,
            workspace::save_text_export,
            workspace::clear_workspace_temporary_files,
            assistant::ai_models,
            assistant::ai_complete,
            assistant::ai_chat_stream,
            chatgpt::chatgpt_accounts,
            chatgpt::chatgpt_sign_in,
            chatgpt::chatgpt_sign_out,
            chatgpt::chatgpt_models,
            chatgpt::chatgpt_complete,
            assistant::ai_set_key,
            assistant::ai_has_key,
            assistant::ai_clear_key,
            bookmark_metadata::fetch_bookmark_metadata,
            request_calendar_notifications,
            notify_calendar_reminder,
            close_workspace_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
