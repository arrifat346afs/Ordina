mod assistant;
mod bookmark_metadata;
mod calendar_reminders;
mod chatgpt;
mod workspace;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WindowEvent};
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
fn quit_workspace(app: AppHandle) {
    app.exit(0);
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
        window.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn show_workspace_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        show_workspace_window(app);
    }));

    builder
        .manage(workspace::WorkspaceRuntime::default())
        .manage(calendar_reminders::CalendarReminders::default())
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    // Cancel synchronously; the webview only flushes its edits before hiding.
                    api.prevent_close();
                    let _ = window.emit_to("main", "workspace-close-requested", ());
                }
            }
        })
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Show Ordina", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Ordina", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let icon = app
                .default_window_icon()
                .cloned()
                .ok_or("The application icon is unavailable")?;

            TrayIconBuilder::with_id("ordina-tray")
                .icon(icon)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_workspace_window(app),
                    "quit" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.emit("tray-quit-requested", ());
                        } else {
                            app.exit(0);
                        }
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_workspace_window(tray.app_handle());
                    }
                })
                .build(app)?;
            calendar_reminders::start(app.handle().clone());
            Ok(())
        })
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
            close_workspace_window,
            quit_workspace,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
