import { invoke } from "@tauri-apps/api/core"
import { changeDesktopWorkspace, flushWorkspace, isDesktop, parseWorkspace, replaceWorkspace, serializeEmptyWorkspace, serializeWorkspace } from "./workspace-storage"

export { isDesktop }
export type WorkspaceInfo = { path: string | null; bytes: number; backupPath: string | null; backupEnabled: boolean; backupIntervalHours: number; backupRetention: number; lastBackup: number | null }
export type BackupEntry = { name: string; timestamp: number; bytes: number }
export type BackupSettings = { enabled: boolean; intervalHours: number; retention: number }

async function desktop<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktop) throw new Error("This action requires the desktop app.")
  try { return await invoke<T>(command, args) } catch (error) { throw error instanceof Error ? error : new Error(String(error)) }
}

export async function getWorkspaceInfo(): Promise<WorkspaceInfo> {
  if (isDesktop) return desktop("workspace_info")
  return { path: null, bytes: new Blob([serializeWorkspace()]).size, backupPath: null, backupEnabled: false, backupIntervalHours: 24, backupRetention: 10, lastBackup: null }
}

export async function chooseWorkspace(): Promise<boolean> {
  const candidate = await desktop<{ path: string; raw: string | null } | null>("choose_workspace_folder")
  if (candidate === null) return false
  if (candidate.raw !== null) parseWorkspace(candidate.raw)
  await changeDesktopWorkspace(() => desktop("activate_workspace", { empty: serializeEmptyWorkspace() }))
  return true
}

export async function openWorkspaceFolder(): Promise<void> { await desktop("open_workspace_folder") }

export async function saveLocalExport(raw: string, kind: "workspace" | "bookmarks"): Promise<boolean> {
  if (isDesktop) return desktop("save_text_export", { raw, kind })
  const workspace = kind === "workspace"
  const url = URL.createObjectURL(new Blob([raw], { type: workspace ? "application/json" : "text/html" }))
  const link = document.createElement("a")
  link.href = url
  link.download = workspace ? "ordina-workspace.json" : "ordina-bookmarks.html"
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}

export function exportWorkspace() { return saveLocalExport(serializeWorkspace(), "workspace") }
export async function importWorkspace(file: File): Promise<void> {
  if (file.size > 64 * 1024 * 1024) throw new Error("Workspace exceeds the 64 MB file limit.")
  await replaceWorkspace(await file.text()).catch((error) => { throw error instanceof Error ? error : new Error(String(error)) })
}

export async function chooseBackupFolder() {
  await desktop("choose_backup_folder")
  return getWorkspaceInfo()
}

export async function updateBackupSettings(settings: BackupSettings) {
  await desktop("update_backup_settings", settings)
  return getWorkspaceInfo()
}

export async function createBackup() {
  await flushWorkspace()
  await desktop("backup_workspace", { automatic: false })
  return getWorkspaceInfo()
}

export function listBackups() { return desktop<BackupEntry[]>("list_workspace_backups") }

export async function restoreBackup(name: string) {
  const raw = await desktop<string>("read_workspace_backup", { name })
  await replaceWorkspace(raw)
}

export async function clearWorkspaceTemporaryFiles() {
  await flushWorkspace()
  if (isDesktop) await desktop("clear_workspace_temporary_files")
}
