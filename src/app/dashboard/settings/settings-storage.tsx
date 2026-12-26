import { DownloadIcon, ExternalLinkIcon, FolderIcon, LoaderCircleIcon, ShieldCheckIcon, UploadIcon } from "lucide-react"
import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { chooseBackupFolder, chooseWorkspace, createBackup, exportWorkspace, getWorkspaceInfo, importWorkspace, isDesktop, listBackups, openWorkspaceFolder, restoreBackup, updateBackupSettings, type BackupEntry, type BackupSettings, type WorkspaceInfo } from "../stores/workspace-io"
import { SettingsCard, SettingsConfirmation, SettingsNotice, SettingsSelect, SettingsToggle, settingsError, type SettingsMessage } from "./settings-controls"
import { formatWorkspaceDate, formatWorkspaceTime } from "./settings-model"
import { useSettingsStore } from "./settings-store"

type Confirmation = { kind: "switch" } | { kind: "import"; file: File } | { kind: "restore"; backup: BackupEntry }

const frequencies = [{ value: "1", label: "Hourly" }, { value: "6", label: "Every 6 hours" }, { value: "12", label: "Every 12 hours" }, { value: "24", label: "Daily" }, { value: "168", label: "Weekly" }]
const retentions = [3, 5, 7, 10, 14, 30].map((value) => ({ value: String(value), label: `${value} backups` }))
const sizeFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${sizeFormatter.format(bytes / 1024)} KiB`
  if (bytes < 1024 ** 3) return `${sizeFormatter.format(bytes / 1024 ** 2)} MiB`
  return `${sizeFormatter.format(bytes / 1024 ** 3)} GiB`
}

function optionsWithCurrent(items: typeof frequencies, value: number, unit: string) {
  return items.some((item) => item.value === String(value)) ? items : [...items, { value: String(value), label: `${value} ${unit}` }]
}

function FolderPath({ path }: { path: string }) {
  return <div className="settings-path" title={path}><FolderIcon aria-hidden="true" /><span>{path}</span></div>
}

export function StorageSettings() {
  const [info, setInfo] = useState<WorkspaceInfo | null>(null)
  const [backups, setBackups] = useState<BackupEntry[] | null>(null)
  const [busy, setBusy] = useState<string | null>("Loading workspace details…")
  const [message, setMessage] = useState<SettingsMessage | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [changing, setChanging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const dateFormat = useSettingsStore(({ settings }) => settings.dateFormat)
  const timeFormat = useSettingsStore(({ settings }) => settings.timeFormat)

  useEffect(() => {
    let active = true
    void getWorkspaceInfo().then((value) => {
      if (active) setInfo(value)
    }, (error: unknown) => {
      if (active) setMessage({ kind: "error", text: settingsError(error) })
    }).finally(() => { if (active) setBusy(null) })
    return () => { active = false }
  }, [])

  function timestamp(ms: number) {
    const date = new Date(ms)
    return `${formatWorkspaceDate(date, dateFormat)} · ${formatWorkspaceTime(date, timeFormat)}`
  }

  async function run(label: string, operation: () => Promise<void | string>) {
    setBusy(label)
    setMessage(null)
    try {
      const result = await operation()
      if (result) setMessage({ kind: "success", text: result })
    } catch (error) {
      setMessage({ kind: "error", text: settingsError(error) })
    } finally {
      setBusy(null)
    }
  }

  function changeBackup(patch: Partial<BackupSettings>) {
    if (!info) return
    void run("Saving backup preferences…", async () => {
      setInfo(await updateBackupSettings({ enabled: info.backupEnabled, intervalHours: info.backupIntervalHours, retention: info.backupRetention, ...patch }))
      if (backups) setBackups(await listBackups())
      return "Backup preferences updated."
    })
  }

  function chooseImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ""
    if (file) setConfirmation({ kind: "import", file })
  }

  function confirm() {
    const action = confirmation
    if (!action) return
    setConfirmation(null)
    setChanging(true)
    const operation = action.kind === "switch" ? run("Selecting workspace folder…", async () => { await chooseWorkspace() })
      : action.kind === "import" ? run("Importing workspace…", () => importWorkspace(action.file))
        : run("Restoring backup…", () => restoreBackup(action.backup.name))
    void operation.finally(() => setChanging(false))
  }

  return <>
    <SettingsNotice message={message} />
    {busy && <p className="settings-notice" role="status"><LoaderCircleIcon className="animate-spin" aria-hidden="true" /> {busy}</p>}
    <SettingsCard title="Workspace location" description="The folder where your notes, tasks, calendar, bookmarks, and settings are saved.">
      {isDesktop ? <div className="settings-path-row">
        <FolderPath path={info?.path ?? (busy ? "Loading folder…" : "Workspace folder unavailable")} />
        <Button variant="outline" aria-label="Choose workspace folder" disabled={!!busy} onClick={() => setConfirmation({ kind: "switch" })}>Choose folder</Button>
      </div> : <p className="settings-caption">This workspace is stored in this browser. Open the desktop app to create or switch a workspace folder.</p>}
    </SettingsCard>
    <SettingsCard title="Storage usage" description="Space used by the local workspace data.">
      {info ? <div className="settings-usage"><strong>{fileSize(info.bytes)}</strong><span>Workspace data on this device</span></div>
        : <p className="settings-caption">{busy ? "Measuring workspace data…" : "Unable to read workspace size."}</p>}
      {!info && !busy && <Button variant="outline" size="sm" onClick={() => { void run("Loading workspace details…", async () => { setInfo(await getWorkspaceInfo()) }) }}>Retry</Button>}
    </SettingsCard>
    <SettingsCard title="Backups" description="Keep copies of your workspace on this device.">
      {isDesktop ? info ? <>
        <SettingsToggle label="Automatic local backups" checked={info.backupEnabled} disabled={!!busy} onChange={(enabled) => changeBackup({ enabled })} />
        <div className="settings-row"><p>Backup location</p><div className="settings-path-row">
          <FolderPath path={info.backupPath ?? "Default backup folder"} />
          <Button variant="outline" aria-label="Choose backup folder" disabled={!!busy} onClick={() => { void run("Selecting backup folder…", async () => {
            setInfo(await chooseBackupFolder())
            setBackups(null)
          }) }}>Choose folder</Button>
        </div></div>
        <SettingsSelect label="Backup frequency" value={String(info.backupIntervalHours)} items={optionsWithCurrent(frequencies, info.backupIntervalHours, "hours")} disabled={!!busy} onChange={(value) => changeBackup({ intervalHours: Number(value) })} />
        <SettingsSelect label="Backups to keep" description="Older backups are removed as new copies are created." value={String(info.backupRetention)} items={optionsWithCurrent(retentions, info.backupRetention, "backups")} disabled={!!busy} onChange={(value) => changeBackup({ retention: Number(value) })} />
        <div className="settings-actions">
          <Button disabled={!!busy} onClick={() => { void run("Creating backup…", async () => {
            setInfo(await createBackup())
            if (backups) setBackups(await listBackups())
            return "Workspace backup created."
          }) }}><UploadIcon />Create backup now</Button>
          <Button variant="outline" disabled={!!busy} onClick={() => { void run("Reading backups…", async () => { setBackups(await listBackups()) }) }}>{backups ? "Refresh backups" : "Show backups"}</Button>
          <span className="settings-caption">Last backup: {info.lastBackup === null ? "Not yet created" : timestamp(info.lastBackup)}</span>
        </div>
        {backups && (backups.length ? <ul className="settings-backups" aria-label="Available backups">
          {backups.map((backup) => <li key={backup.name}><span>{timestamp(backup.timestamp)}<small>{fileSize(backup.bytes)}</small></span>
            <Button variant="outline" size="sm" disabled={!!busy} aria-label={`Restore backup from ${timestamp(backup.timestamp)}`} onClick={() => setConfirmation({ kind: "restore", backup })}>Restore</Button></li>)}
        </ul> : <p className="settings-caption settings-actions">No backups in this folder yet.</p>)}
      </> : <p className="settings-caption">{busy ? "Loading backup settings…" : "Backup settings are unavailable."}</p>
        : <p className="settings-caption">Automatic and local folder backups are available in the desktop app. You can still export a backup below.</p>}
    </SettingsCard>
    <SettingsCard title="Import and export" description="Move your workspace between devices or create a portable copy.">
      <div className="settings-actions">
        <Button variant="outline" disabled={!!busy} onClick={() => { void run("Exporting workspace…", async () => {
          if (await exportWorkspace()) return "Workspace exported."
        }) }}><DownloadIcon />Export workspace</Button>
        <Button variant="outline" disabled={!!busy} onClick={() => fileInput.current?.click()}><UploadIcon />Import workspace</Button>
        <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={chooseImport} />
      </div>
    </SettingsCard>
    <div className="settings-storage-footer">
      <span><ShieldCheckIcon />Your workspace files stay on this device.</span>
      {isDesktop && <Button variant="link" size="sm" disabled={!!busy || !info?.path} onClick={() => { void run("Opening workspace folder…", openWorkspaceFolder) }}>Open workspace folder <ExternalLinkIcon /></Button>}
    </div>
    {confirmation?.kind === "switch" && <SettingsConfirmation title="Choose a workspace folder?" description="Choose an existing workspace or an empty folder for a new one. Switching reloads the app. Save any unsaved note edits first; your current workspace folder won’t be removed." confirmLabel="Choose folder" onCancel={() => setConfirmation(null)} onConfirm={confirm} />}
    {confirmation?.kind === "import" && <SettingsConfirmation title="Replace this workspace?" description={`Importing ${confirmation.file.name} replaces the current workspace and reloads the app. ${isDesktop ? "The current saved workspace is backed up first." : "Cancel and export your current workspace first if you need a copy."} Unsaved note edits will be lost.`} confirmLabel="Replace with import" destructive onCancel={() => setConfirmation(null)} onConfirm={confirm} />}
    {confirmation?.kind === "restore" && <SettingsConfirmation title="Restore this backup?" description={`This replaces the workspace with the backup from ${timestamp(confirmation.backup.timestamp)} and reloads the app. The current saved workspace is backed up first. Unsaved note edits will be lost.`} confirmLabel="Restore backup" destructive onCancel={() => setConfirmation(null)} onConfirm={confirm} />}
    {changing && <Dialog open>
      <DialogContent showCloseButton={false}>
        <DialogHeader><DialogTitle>{busy ?? "Changing workspace…"}</DialogTitle><DialogDescription>The app is preparing the workspace before reloading.</DialogDescription></DialogHeader>
        <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
      </DialogContent>
    </Dialog>}
  </>
}
