import { CalendarDaysIcon, FileTextIcon, FolderIcon, FolderOpenIcon, PlusIcon, SearchIcon, SparklesIcon, XIcon } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useNoteTabsStore } from "../stores/note-tabs-store"
import { useNotesStore } from "../stores/notes-store"
import { useTasksStore } from "../stores/tasks-store"
import { dateKey, formatDue, projects, type Project } from "../task-model"
import { WorkspaceHeading } from "../workspace-heading"
import { NoteActions } from "./note-actions"
import { NoteEditor } from "./note-editor"
import { relatedNoteId, type LibraryNote } from "./note-model"

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

function formatUpdated(updated: string) {
  return updated.includes("T") ? dateTime.format(new Date(updated)) : formatDue(updated, true)
}

export default function NotesWorkspace({ onOpenTask }: { onOpenTask: (id: string) => void }) {
  const tasks = useTasksStore((state) => state.tasks)
  const { notes, addNote, updateNote, deleteNote } = useNotesStore()
  const { tabs, activeId, openNote, closeNote, retainNotes } = useNoteTabsStore()
  const [folder, setFolder] = useState<Project | "all">("all")
  const [query, setQuery] = useState("")
  const [pane, setPane] = useState<"library" | "editor" | "actions">("editor")
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const search = useRef<HTMLInputElement>(null)

  const library = useMemo(() => {
    const result: LibraryNote[] = notes.map((note) => ({ ...note, kind: "standalone" }))
    for (const { id, title, project, relatedNote, notes: body } of tasks) {
      const source = { taskId: id, taskTitle: title, project }
      if (relatedNote) result.push({ ...relatedNote, ...source, id: relatedNoteId(id), kind: "related" })
      const taskNoteId = `task:${id}`
      if (body.trim() || tabs.includes(taskNoteId)) result.push({ ...source, id: taskNoteId, title, body, updated: "", kind: "task" })
    }
    return result.sort((a, b) => b.updated.localeCompare(a.updated))
  }, [notes, tasks, tabs])
  const byId = useMemo(() => new Map(library.map((note) => [note.id, note])), [library])

  useEffect(() => {
    retainNotes(new Set(byId.keys()))
    if (activeId === undefined && !useNoteTabsStore.getState().tabs.length && library[0]) openNote(library[0].id)
  }, [activeId, byId, library, openNote, retainNotes])

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" || event.defaultPrevented) return
      event.preventDefault()
      setPane("library")
      requestAnimationFrame(() => search.current?.focus())
    }
    window.addEventListener("keydown", focusSearch)
    return () => window.removeEventListener("keydown", focusSearch)
  }, [])

  const active = activeId ? byId.get(activeId) : undefined
  const matches = query.trim().toLowerCase()
  const visible = library.filter((note) => (folder === "all" || note.project === folder)
    && (!matches || note.title.toLowerCase().includes(matches) || note.body.toLowerCase().includes(matches)))

  function showNote(id: string) {
    openNote(id)
    setPane("editor")
  }

  function createNote() {
    const project = folder === "all" ? active?.project ?? "Personal" : folder
    setQuery("")
    showNote(addNote(project))
  }

  function saveNote(note: LibraryNote, patch: { title?: string; body?: string }) {
    if (note.kind === "standalone") updateNote(note.id, patch)
    else useTasksStore.getState().updateTask(note.taskId, (task) => {
      if (note.kind === "task") return { ...task, notes: patch.body ?? task.notes }
      if (!task.relatedNote) return task
      return { ...task, relatedNote: { ...task.relatedNote, ...patch, updated: dateKey(new Date()) } }
    })
  }

  return (
    <div className="notes-workspace">
      <header className="workspace-toolbar notes-header">
        <WorkspaceHeading title="Notes" icon={FileTextIcon}>
          <Button className="notes-library-toggle" variant="ghost" size="icon-sm" aria-label="Note library" aria-pressed={pane === "library"} onClick={() => setPane(pane === "library" ? "editor" : "library")}><FolderOpenIcon /></Button>
          <Button className="notes-actions-toggle" variant="ghost" size="icon-sm" aria-label="Show note actions" aria-pressed={pane === "actions"} onClick={() => setPane(pane === "actions" ? "editor" : "actions")}><SparklesIcon /></Button>
        </WorkspaceHeading>
      </header>
      <div className="notes-layout" data-pane={pane}>
        <aside className="notes-library" aria-label="Note library">
          <header className="notes-pane-heading"><h2>Library</h2><Button variant="ghost" size="icon-sm" aria-label="New note" onClick={createNote}><PlusIcon /></Button></header>
          <div className="notes-search">
            <SearchIcon aria-hidden="true" />
            <Input ref={search} type="search" aria-label="Search notes" placeholder="Search notes…" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
          </div>
          <nav className="notes-folders" aria-label="Note folders">
            <Button size="sm" variant={folder === "all" ? "secondary" : "ghost"} aria-pressed={folder === "all"} onClick={() => setFolder("all")}><FolderOpenIcon />All notes</Button>
            {projects.map((project) => <Button key={project} size="sm" variant={folder === project ? "secondary" : "ghost"} aria-pressed={folder === project} onClick={() => setFolder(project)}><FolderIcon />{project}</Button>)}
          </nav>
          <div className="notes-library-results">
            {visible.length > 0 ? <ul className="notes-list">
              {visible.map((note) => <li key={note.id}>
                <button type="button" className="notes-list-item" aria-pressed={note.id === activeId} onClick={() => showNote(note.id)}>
                  <FileTextIcon aria-hidden="true" />
                  <span><strong>{note.title.trim() || "Untitled note"}</strong><small>{note.updated ? formatUpdated(note.updated) : note.project}</small></span>
                </button>
              </li>)}
            </ul> : <p className="notes-pane-empty">{matches ? "No notes match your search." : "No notes in this folder."}</p>}
          </div>
        </aside>
        <section className="notes-document" aria-label="Note editor">
          <div className="notes-tab-bar">
            <div className="notes-tabs" role="group" aria-label="Open notes">
              {tabs.map((id) => {
                const note = byId.get(id)
                if (!note) return null
                const title = note.title.trim() || "Untitled note"
                return <div key={id} className="notes-tab" data-active={activeId === id}>
                  <button type="button" className="notes-tab-title" aria-pressed={activeId === id} onClick={() => showNote(id)}><FileTextIcon /><span>{title}</span></button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Close ${title}`} title={`Close ${title}`} onClick={() => closeNote(id)}><XIcon /></Button>
                </div>
              })}
            </div>
            <Button size="icon-sm" variant="ghost" aria-label="Open a new note tab" title="New note" onClick={createNote}><PlusIcon /></Button>
          </div>
          {active ? (
            <NoteDocument key={active.id} note={active} onChange={(patch) => saveNote(active, patch)} />
          ) : <div className="notes-document-empty">
            <FileTextIcon /><h2>No note open</h2><p>Choose one from the library or start a new note.</p>
            <Button onClick={createNote}><PlusIcon />New note</Button>
          </div>}
        </section>
        <NoteActions note={active} onOpenTask={onOpenTask} onDelete={() => setDeleteId(active?.id ?? null)} />
      </div>
      {deleteId && <Dialog open onOpenChange={(open) => { if (!open) setDeleteId(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete note?</DialogTitle><DialogDescription>This removes the note from your library. Tasks already added from it will stay on the board.</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { closeNote(deleteId); deleteNote(deleteId); setDeleteId(null) }}>Delete note</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </div>
  )
}

function NoteDocument({ note, onChange }: { note: LibraryNote; onChange: (patch: { title?: string; body?: string }) => void }) {
  const heading = <header className="notes-document-header">
    {note.kind === "task" ? <h2>{note.title}</h2> : <input className="notes-title-input" aria-label="Note title" placeholder="Untitled note" value={note.title} onChange={(event) => onChange({ title: event.currentTarget.value })} autoFocus={!note.title} />}
    <p className="notes-document-meta">
      {note.updated && <span><CalendarDaysIcon /> <time dateTime={note.updated}>{formatUpdated(note.updated)}</time></span>}
      <span><FolderIcon /> {note.project}</span>
    </p>
  </header>

  if (note.kind === "task") return <div className="notes-document-scroll">
    {heading}
    <textarea className="notes-plain-text" aria-label="Note body" placeholder="Write a note…" value={note.body} onChange={(event) => onChange({ body: event.currentTarget.value })} />
  </div>

  return <NoteEditor body={note.body} onChange={(body) => onChange({ body })}>{heading}</NoteEditor>
}
