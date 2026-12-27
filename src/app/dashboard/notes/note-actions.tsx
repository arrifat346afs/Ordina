import { ArrowUpRightIcon, FileTextIcon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react"
import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { providerConnection, requestAIAssistance } from "../settings/settings-ai-client"
import { settingsError } from "../settings/settings-controls"
import { type AISettings } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useNotesStore } from "../stores/notes-store"
import { useTasksStore } from "../stores/tasks-store"
import { isDesktop } from "../stores/workspace-storage"
import { projects } from "../task-model"
import { newTaskFields } from "../task-seed"
import { uncheckedNoteItems } from "./note-format"
import type { LibraryNote } from "./note-model"

const folders = projects.map((project) => ({ value: project, label: project }))
const assistanceOptions = [
  { value: "summary", label: "Summarize", instruction: "Give a short summary of this note." },
  { value: "actions", label: "Identify action items", instruction: "List actionable next steps mentioned in this note. Do not invent any." },
  { value: "writing", label: "Suggest edits", instruction: "Suggest specific edits for clarity and concision without changing the meaning." },
] as const

export function NoteActions({ note, onOpenTask, onDelete }: { note: LibraryNote | undefined; onOpenTask: (id: string) => void; onDelete: () => void }) {
  const tasks = useTasksStore((state) => state.tasks)
  const aiEnabled = useSettingsStore(({ settings }) => settings.ai.enabled)
  const kind = note?.kind
  const body = note?.body
  const checklist = useMemo(() => body && kind !== "task" ? uncheckedNoteItems(body) : [], [body, kind])
  const imported = new Set(tasks.flatMap(({ noteSource }) => noteSource && noteSource.id === note?.id ? [noteSource.item] : []))
  const pending = checklist.filter((item) => !imported.has(item))

  function addChecklistTasks() {
    if (!note || !pending.length) return
    useTasksStore.getState().addTasks(...pending.map((title) => ({
      ...newTaskFields("inbox"), id: crypto.randomUUID(), title, project: note.project,
      checklist: [], notes: "", noteSource: { id: note.id, item: title },
    })))
  }

  return (
    <aside className="notes-actions" aria-label="Note actions">
      <header className="notes-pane-heading"><SparklesIcon /><h2>Note actions</h2></header>
      {note ? (
        <div className="notes-actions-body">
          <div className="notes-current-label"><FileTextIcon /><span>{note.title.trim() || "Untitled note"}</span></div>
          {note.kind === "standalone" ? (
            <section className="notes-action-card">
              <h3>Folder</h3>
              <Select items={folders} value={note.project} onValueChange={(project) => {
                if (project) useNotesStore.getState().updateNote(note.id, { project })
              }}>
                <SelectTrigger aria-label="Note folder" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>{folders.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </section>
          ) : (
            <section className="notes-action-card">
              <h3>Linked task</h3>
              <Button variant="outline" size="sm" className="h-auto justify-between whitespace-normal text-left" onClick={() => onOpenTask(note.taskId)}>{note.taskTitle}<ArrowUpRightIcon /></Button>
            </section>
          )}
          {note.kind !== "task" && <section className="notes-action-card">
            <h3>Checklist to tasks</h3>
            {pending.length > 0 ? <>
              <p>Add these unchecked items to Inbox without changing the note.</p>
              <ul>{pending.map((item) => <li key={item}>{item}</li>)}</ul>
              <Button size="sm" onClick={addChecklistTasks}><PlusIcon /> Add {pending.length} {pending.length === 1 ? "task" : "tasks"}</Button>
            </> : <p>{checklist.length > 0 ? "These checklist items are already on your task board." : "Add an unchecked checklist item to the note to create a task from it."}</p>}
          </section>}
          {isDesktop && aiEnabled && <NoteAssistance key={note.id} note={note} />}
          {note.kind === "standalone" && <Button variant="ghost" className="justify-start text-destructive" onClick={onDelete}><Trash2Icon /> Delete note</Button>}
        </div>
      ) : <p className="notes-pane-empty">Open a note to see its actions.</p>}
    </aside>
  )
}

type AssistanceRequest = { settings: AISettings; prompt: string }

function NoteAssistance({ note }: { note: LibraryNote }) {
  const ai = useSettingsStore(({ settings }) => settings.ai)
  const [selection, setSelection] = useState<(typeof assistanceOptions)[number]["value"]>("summary")
  const [pending, setPending] = useState<AssistanceRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState("")
  const [error, setError] = useState("")

  async function run(request: AssistanceRequest, consent: boolean) {
    setPending(null)
    setBusy(true)
    setResult("")
    setError("")
    try { setResult(await requestAIAssistance(request.settings, request.prompt, consent)) }
    catch (error) { setError(settingsError(error)) }
    finally { setBusy(false) }
  }

  function request() {
    const action = assistanceOptions.find(({ value }) => value === selection)
    if (!action || !note.body.trim()) return
    setError("")
    try {
      const connection = providerConnection(ai)
      const request = {
        settings: { ...ai, ...connection },
        prompt: `${action.instruction}\n\nNote title: ${note.title}\n\n${note.body}`,
      }
      if (ai.provider === "cloud" || ai.provider === "chatgpt") setPending(request)
      else void run(request, false)
    } catch (error) {
      setError(settingsError(error))
    }
  }

  return <section className="notes-action-card">
    <h3>AI assistant</h3>
    {!ai.model.trim() ? <p>Choose a provider and model in Settings to use the assistant.</p> : <>
      <Select items={assistanceOptions} value={selection} onValueChange={(value) => { if (value) setSelection(value) }}>
        <SelectTrigger className="w-full" aria-label="Note assistance action"><SelectValue /></SelectTrigger>
        <SelectContent>{assistanceOptions.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
      </Select>
      <Button variant="outline" size="sm" onClick={request} disabled={busy || !note.body.trim()}><SparklesIcon />Request assistance</Button>
      {busy && <p role="status">Waiting for the provider…</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {result && <pre className="note-ai-result" role="status">{result}</pre>}
    </>}
    {pending && <Dialog open onOpenChange={(open) => { if (!open) setPending(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pending.settings.provider === "chatgpt" ? "Send this note to ChatGPT?" : "Send this note to your cloud provider?"}</DialogTitle>
          <DialogDescription>The title and saved contents of “{note.title || "Untitled note"}” will be sent to {pending.settings.provider === "chatgpt" ? "OpenAI using your ChatGPT plan" : pending.settings.endpoint}. This approval applies to this request only.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPending(null)}>Cancel</Button>
          <Button onClick={() => { void run(pending, true) }}>Send note</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </section>
}
