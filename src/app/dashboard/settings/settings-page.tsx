import { isTauri } from "@tauri-apps/api/core"
import { FolderIcon, KeyboardIcon, MonitorIcon, SettingsIcon, ShieldIcon, SparklesIcon, SquarePenIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { requestCalendarReminderPermission } from "../calendar/calendar-reminders"
import { clearBookmarkPreviews } from "../stores/bookmarks-store"
import { clearWorkspaceTemporaryFiles } from "../stores/workspace-io"
import { useWorkspacePreferencesStore } from "../stores/workspace-preferences-store"
import { views } from "../task-model"
import { WorkspaceHeading } from "../workspace-heading"
import { CommunityThemeGallery } from "./community-theme-gallery"
import { AISettingsPanel } from "./settings-ai"
import { SettingsCard, SettingsConfirmation, SettingsNotice, SettingsRow, SettingsSelect, SettingsToggle, settingsError, type SettingsMessage } from "./settings-controls"
import { startupPages } from "./settings-model"
import { ShortcutSettings } from "./settings-shortcuts"
import { StorageSettings } from "./settings-storage"
import { useSettingsStore } from "./settings-store"
import { ThemePicker } from "./theme-picker"
import { resolvePalette } from "./theme-palettes"
import "./settings.css"

const categories = {
  general: { title: "General", description: "Set how the workspace opens and how dates and reminders are shown.", icon: SettingsIcon, Panel: GeneralSettings },
  storage: { title: "Workspace & storage", description: "Manage your local workspace, storage, backups, and data transfer.", icon: FolderIcon, Panel: StorageSettings },
  appearance: { title: "Appearance", description: "Make the workspace easier to read and comfortable to use.", icon: MonitorIcon, Panel: AppearanceSettings },
  editor: { title: "Editor", description: "Set how your notes look, feel, and save.", icon: SquarePenIcon, Panel: EditorSettings },
  ai: { title: "AI assistant", description: "Choose if and how you use AI in your workspace.", icon: SparklesIcon, Panel: AISettingsPanel },
  shortcuts: { title: "Keyboard shortcuts", description: "Review and customize the keys you use to move around the workspace.", icon: KeyboardIcon, Panel: ShortcutSettings },
  privacy: { title: "Privacy", description: "Control what leaves this device and remove cached previews.", icon: ShieldIcon, Panel: PrivacySettings },
} as const
const categoryKeys = Object.keys(categories) as (keyof typeof categories)[]
const taskViews = views.map((value) => ({ value, label: value }))
const startupOptions = startupPages.map((value) => ({ value, label: value }))
const weekDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((label, value) => ({ label, value: String(value) }))

export function SettingsPage() {
  const [category, setCategory] = useState<keyof typeof categories>("storage")
  const { title, description, icon: PanelIcon, Panel } = categories[category]

  return <div className="settings-page">
    <header className="workspace-toolbar"><WorkspaceHeading title="Settings" /></header>
    <div className="settings-layout">
      <nav className="settings-categories" aria-label="Settings categories">
        {categoryKeys.map((key) => {
          const { title, icon: Icon } = categories[key]
          return <Button key={key} variant={key === category ? "secondary" : "ghost"} aria-current={key === category ? "true" : undefined} onClick={() => setCategory(key)}><Icon aria-hidden="true" />{title}</Button>
        })}
      </nav>
      <section key={category} className="settings-panel" aria-labelledby="settings-category-title">
        <header className="settings-panel-title"><PanelIcon aria-hidden="true" /><div><h2 id="settings-category-title">{title}</h2><p>{description}</p></div></header>
        <Panel />
      </section>
    </div>
  </div>
}

function GeneralSettings() {
  const { settings, updateSettings } = useSettingsStore()
  const { defaultView, setDefaultView } = useWorkspacePreferencesStore()
  const [message, setMessage] = useState<SettingsMessage | null>(null)
  const [requesting, setRequesting] = useState(false)

  async function setNotifications(enabled: boolean) {
    setMessage(null)
    if (!enabled) { updateSettings({ notifications: false }); return }
    setRequesting(true)
    try {
      const native = await requestCalendarReminderPermission()
      updateSettings({ notifications: true })
      setMessage({ kind: "success", text: native
        ? "Calendar reminders are enabled."
        : "Calendar reminders will appear in the app. Allow system notifications in your device settings to receive them outside the window while the app is running." })
    } catch (error) {
      setMessage({ kind: "error", text: settingsError(error) })
    } finally {
      setRequesting(false)
    }
  }

  return <>
    <SettingsCard title="Startup" description="Choose what you see on launch.">
      <SettingsSelect label="Startup page" value={settings.startupPage} items={startupOptions} onChange={(startupPage) => updateSettings({ startupPage })} />
      <SettingsSelect label="Default task view" value={defaultView} items={taskViews} onChange={setDefaultView} />
    </SettingsCard>
    <SettingsCard title="Date & time" description="Set how dates, times, and weeks appear in the workspace.">
      <SettingsSelect label="Date format" value={settings.dateFormat} items={[{ value: "system", label: "System locale" }, { value: "iso", label: "YYYY-MM-DD" }, { value: "day-first", label: "DD/MM/YYYY" }, { value: "month-first", label: "MM/DD/YYYY" }]} onChange={(dateFormat) => updateSettings({ dateFormat })} />
      <SettingsSelect label="Time format" value={settings.timeFormat} items={[{ value: "system", label: "System locale" }, { value: "12h", label: "12-hour" }, { value: "24h", label: "24-hour" }]} onChange={(timeFormat) => updateSettings({ timeFormat })} />
      <SettingsSelect label="First day of the week" value={String(settings.firstDayOfWeek)} items={weekDays} onChange={(value) => updateSettings({ firstDayOfWeek: Number(value) as typeof settings.firstDayOfWeek })} />
    </SettingsCard>
    <SettingsCard title="Notifications" description={isTauri()
      ? "Get calendar reminders even when the window is closed. Quit Ordina from the system tray to stop reminders."
      : "Get calendar reminders while this browser tab is open."}>
      <SettingsToggle label="Calendar reminder notifications" checked={settings.notifications} disabled={requesting} onChange={(enabled) => { void setNotifications(enabled) }} />
      {requesting && <p className="settings-notice" role="status">Requesting notification permission…</p>}
      <SettingsNotice message={message} />
    </SettingsCard>
  </>
}

const accents = [
  { value: "default", label: "Default" }, { value: "gold", label: "Gold" }, { value: "blue", label: "Blue" },
] as const

function AppearanceSettings() {
  const { settings, updateSettings } = useSettingsStore()
  return <>
    <SettingsCard title="Theme" description="Choose a color palette and display mode.">
      <SettingsSelect label="Theme mode" value={settings.theme} items={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "System" }]} onChange={(theme) => updateSettings({ theme })} />
      <ThemePicker />
      {resolvePalette(settings.palette, settings.communityThemes) === "default" && <SettingsRow label="Accent color">{(id) => <div className="settings-swatches" role="group" aria-labelledby={id}>
        {accents.map(({ value, label }) => <Button key={value} variant={value === settings.accent ? "secondary" : "outline"} size="sm" aria-pressed={value === settings.accent} onClick={() => updateSettings({ accent: value })}><span className="settings-swatch" data-accent-option={value} aria-hidden="true" />{label}</Button>)}
      </div>}</SettingsRow>}
    </SettingsCard>
    <CommunityThemeGallery />
    <SettingsCard title="Interface" description="Adjust spacing, text size, and navigation.">
      <SettingsSelect label="Density" value={settings.density} items={[{ value: "comfortable", label: "Comfortable" }, { value: "compact", label: "Compact" }]} onChange={(density) => updateSettings({ density })} />
      <SettingsSelect label="Interface font size" value={settings.fontSize} items={[{ value: "small", label: "Small" }, { value: "default", label: "Default" }, { value: "large", label: "Large" }]} onChange={(fontSize) => updateSettings({ fontSize })} />
      <SettingsSelect label="Desktop sidebar" value={settings.sidebar} items={[{ value: "expanded", label: "Expanded" }, { value: "collapsed", label: "Collapsed" }]} onChange={(sidebar) => updateSettings({ sidebar })} />
      <SettingsToggle label="Reduce motion" description="Turn off most workspace animations and theme transitions." checked={settings.reducedMotion} onChange={(reducedMotion) => updateSettings({ reducedMotion })} />
    </SettingsCard>
  </>
}

const editorSizes = [12, 14, 16, 18, 20, 22, 24].map((value) => ({ value: String(value), label: `${value} px` }))
function EditorSettings() {
  const { settings, updateSettings } = useSettingsStore()
  return <>
    <SettingsCard title="Typography" description="These settings apply to note text without changing your saved content.">
      <SettingsSelect label="Editor font" value={settings.editorFont} items={[{ value: "system", label: "System sans-serif" }, { value: "serif", label: "Serif" }, { value: "monospace", label: "Monospace" }]} onChange={(editorFont) => updateSettings({ editorFont })} />
      <SettingsSelect label="Editor font size" value={String(settings.editorFontSize)} items={editorSizes} onChange={(value) => updateSettings({ editorFontSize: Number(value) })} />
      <SettingsSelect label="Starting block style" description="Formatting for the first block of a blank rich-text note." value={settings.defaultBlock} items={[{ value: "paragraph", label: "Normal text" }, { value: "heading2", label: "Heading 2" }, { value: "heading3", label: "Heading 3" }]} onChange={(defaultBlock) => updateSettings({ defaultBlock })} />
    </SettingsCard>
    <SettingsCard title="Writing & saving">
      <SettingsToggle label="Spell check" description="Use the spelling support provided by your browser or operating system, when available." checked={settings.spellcheck} onChange={(spellcheck) => updateSettings({ spellcheck })} />
      <SettingsToggle label="Automatically save notes" description="When off, edits stay in a draft until you select Save in the note editor. Unsaved drafts are cleared when the app closes." checked={settings.autosave} onChange={(autosave) => updateSettings({ autosave })} />
    </SettingsCard>
  </>
}

function PrivacySettings() {
  const fetchBookmarkMetadata = useSettingsStore(({ settings }) => settings.fetchBookmarkMetadata)
  const update = useSettingsStore((state) => state.updateSettings)
  const [confirm, setConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [message, setMessage] = useState<SettingsMessage | null>(null)

  async function clearCachedData() {
    setConfirm(false)
    setClearing(true)
    setMessage(null)
    try {
      clearBookmarkPreviews()
      await clearWorkspaceTemporaryFiles()
      setMessage({ kind: "success", text: "Cached data cleared." })
    } catch (error) {
      setMessage({ kind: "error", text: settingsError(error) })
    } finally {
      setClearing(false)
    }
  }

  return <>
    <SettingsCard title="Local by default" description="This workspace requires no account, telemetry, or internet connection.">
      <ul className="settings-privacy-list">
        <li><strong>Bookmarks</strong> can contact a public webpage and its image hosts to retrieve the title, description, and preview. Opening a bookmark uses your default browser.</li>
        <li><strong>Local AI</strong> connects to a model server on this computer. A cloud AI provider is optional and receives note content only after you confirm a request.</li>
        <li><strong>Workspace and backups</strong> stay in the locations you choose. API keys are not included in workspace imports, exports, or backups.</li>
      </ul>
    </SettingsCard>
    <SettingsCard title="Bookmark privacy">
      <SettingsToggle label="Automatically fetch bookmark metadata" checked={fetchBookmarkMetadata} onChange={(enabled) => update({ fetchBookmarkMetadata: enabled })} description="Contact public websites when adding bookmarks to look up titles, descriptions, and preview images. Turn off to add links without contacting the websites." />
      <SettingsRow label="Cached previews and temporary files" description="Remove cached bookmark images and icons, and temporary workspace files left by interrupted writes. Bookmark links, text, tags, and notes are kept.">{() => (
        <Button variant="outline" disabled={clearing} onClick={() => setConfirm(true)}><Trash2Icon />{clearing ? "Clearing…" : "Clear cached data"}</Button>
      )}</SettingsRow>
      <SettingsNotice message={message} />
    </SettingsCard>
    {confirm && <SettingsConfirmation title="Clear cached data?" description="Bookmark images, icons, and old temporary files will be removed. Your bookmark links, text, and workspace backups will be kept." confirmLabel="Clear cached data" onCancel={() => setConfirm(false)} onConfirm={() => { void clearCachedData() }} />}
  </>
}
