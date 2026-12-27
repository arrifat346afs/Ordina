import { RotateCcwIcon } from "lucide-react"
import { useState, type KeyboardEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { SettingsCard, SettingsNotice, SettingsRow, type SettingsMessage } from "./settings-controls"
import { conflictingShortcut, defaultShortcuts, isReservedShortcut, shortcutFromEvent, shortcutLabels, type ShortcutAction } from "./settings-model"
import { useSettingsStore } from "./settings-store"

const actions = [
  { id: "todaySearch", label: "Open command palette", description: "Find tools, tasks, and notes from any workspace page." },
  { id: "notesSearch", label: "Search notes", description: "Go to Notes and focus the library search box." },
  { id: "bookmarkSearch", label: "Search bookmarks", description: "Go to Bookmarks and focus its search box." },
  { id: "sidebar", label: "Toggle sidebar", description: "Open or close the sidebar when you’re not typing." },
  { id: "aiChat", label: "Toggle AI chat", description: "Open or close the AI chat from any workspace page." },
] as const

export function ShortcutSettings() {
  const shortcuts = useSettingsStore(({ settings }) => settings.shortcuts)
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const [editing, setEditing] = useState<(typeof actions)[number] | null>(null)
  const [message, setMessage] = useState<SettingsMessage | null>(null)

  function save(action: ShortcutAction, binding: string) {
    updateSettings({ shortcuts: { ...shortcuts, [action]: binding } })
    setMessage({ kind: "success", text: "Shortcut updated." })
    setEditing(null)
  }

  return <>
    <SettingsCard title="Workspace shortcuts" description="Record a shortcut using Ctrl or Command and a letter or digit. Add Shift or Alt if needed.">
      {actions.map((action) => <SettingsRow key={action.id} label={action.label} description={action.description}>{() => (
        <Button variant="outline" aria-label={`Change shortcut for ${action.label} (currently ${shortcutLabels(shortcuts[action.id]).visible})`} onClick={() => { setMessage(null); setEditing(action) }}>
          <kbd>{shortcutLabels(shortcuts[action.id]).visible}</kbd><span>Change</span>
        </Button>
      )}</SettingsRow>)}
      <div className="settings-actions"><Button variant="outline" disabled={actions.every(({ id }) => defaultShortcuts[id] === shortcuts[id])} onClick={() => {
        updateSettings({ shortcuts: defaultShortcuts })
        setMessage({ kind: "success", text: "Default shortcuts restored." })
      }}><RotateCcwIcon />Reset to defaults</Button></div>
      <SettingsNotice message={message} />
    </SettingsCard>
    <SettingsCard title="Built-in shortcuts" description="These shortcuts are provided by the workspace and editor and cannot be reassigned here.">
      <SettingsRow label="Bold" description="In the rich-text editor.">{() => <kbd>{shortcutLabels("Mod+B").visible}</kbd>}</SettingsRow>
      <SettingsRow label="Italic" description="In the rich-text editor.">{() => <kbd>{shortcutLabels("Mod+I").visible}</kbd>}</SettingsRow>
      <SettingsRow label="Undo" description="In the rich-text editor.">{() => <kbd>{shortcutLabels("Mod+Z").visible}</kbd>}</SettingsRow>
    </SettingsCard>
    {editing && <ShortcutRecorder action={editing} binding={shortcuts[editing.id]} onCancel={() => setEditing(null)} onSave={(binding) => save(editing.id, binding)} />}
  </>
}

function ShortcutRecorder({ action, binding, onCancel, onSave }: { action: (typeof actions)[number]; binding: string; onCancel: () => void; onSave: (binding: string) => void }) {
  const shortcuts = useSettingsStore(({ settings }) => settings.shortcuts)
  const [draft, setDraft] = useState(binding)
  const [error, setError] = useState<string | null>(null)

  function record(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" || event.key === "Tab") return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat || ["Shift", "Alt", "Control", "Meta"].includes(event.key)) return
    const next = shortcutFromEvent(event.nativeEvent)
    if (!next) { setError("Use Ctrl or Command with a letter or digit."); return }
    setDraft(next)
    const conflict = conflictingShortcut(shortcuts, action.id, next)
    const other = actions.find(({ id }) => id === conflict)
    setError(other ? `This shortcut is already assigned to ${other.label}.` : isReservedShortcut(next, action.id) ? "This shortcut is reserved by the workspace, editor, or browser." : null)
  }

  return <Dialog open onOpenChange={(open) => { if (!open) onCancel() }}>
    <DialogContent>
      <DialogHeader><DialogTitle>Change shortcut: {action.label}</DialogTitle><DialogDescription>Focus the field and press the keys together. Then select Save shortcut.</DialogDescription></DialogHeader>
      <Input readOnly autoFocus aria-label="Record new shortcut" value={shortcutLabels(draft).visible} onKeyDown={record} />
      <SettingsNotice message={error ? { kind: "error", text: error } : null} />
      <DialogFooter><Button variant="outline" onClick={onCancel}>Cancel</Button><Button disabled={!!error || draft === binding} onClick={() => onSave(draft)}>Save shortcut</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}
