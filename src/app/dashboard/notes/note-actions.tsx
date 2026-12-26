import { ArrowUpRightIcon, FileTextIcon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react"
import { useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useNotesStore } from "../stores/notes-store"
import { useTasksStore } from "../stores/tasks-store"
import { projects } from "../task-model"
import { newTaskFields } from "../task-seed"
import { uncheckedNoteItems } from "./note-format"
import type { LibraryNote } from "./note-model"

const folders = projects.map((project) => ({ value: project, label: project }))

export function NoteActions({ note, onOpenTask, onDelete }: { note: LibraryNote | undefined; onOpenTask: (id: string) => void; onDelete: () => void }) {
  const tasks = useTasksStore((state) => state.tasks)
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
          {note.kind === "standalone" && <Button variant="ghost" className="justify-start text-destructive" onClick={onDelete}><Trash2Icon /> Delete note</Button>}
        </div>
      ) : <p className="notes-pane-empty">Open a note to see its actions.</p>}
    </aside>
  )
}
