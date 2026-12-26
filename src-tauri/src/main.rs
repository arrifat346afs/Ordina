// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    configure_webkit_compositing();

    ordina_lib::run()
}

#[cfg(target_os = "linux")]
fn configure_webkit_compositing() {
    use std::{env, path::Path};

    const FORCE_RENDERER: &str = "WEBKIT_FORCE_DMABUF_RENDERER";
    const FORCE_SHARED_MEMORY: &str = "WEBKIT_DMABUF_RENDERER_FORCE_SHM";
    let renderer_overrides = [
        FORCE_RENDERER,
        FORCE_SHARED_MEMORY,
        "WEBKIT_DISABLE_DMABUF_RENDERER",
        "WEBKIT_DISABLE_COMPOSITING_MODE",
    ];

    if !Path::new("/sys/module/nvidia").is_dir()
        || renderer_overrides
            .iter()
            .any(|name| env::var_os(name).is_some())
    {
        return;
    }

    // WebKitGTK can disable compositing on NVIDIA, leaving backdrop filters unpainted.
    // Keep the compositor running without relying on DMA-BUF buffer sharing.
    // SAFETY: Called from main before Tauri or GTK starts any threads.
    unsafe {
        env::set_var(FORCE_RENDERER, "1");
        env::set_var(FORCE_SHARED_MEMORY, "1");
    }
}
