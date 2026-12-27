import { useMemo, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { buildNoteLibrary } from "./notes/note-model"
import { startupPages } from "./settings/settings-model"
import { useNotesStore } from "./stores/notes-store"
import { useNoteTabsStore } from "./stores/note-tabs-store"
import { useTaskBrowsingStore } from "./stores/task-browsing-store"
import { useTasksStore } from "./stores/tasks-store"
import { useWorkspaceNavigationStore } from "./stores/workspace-navigation-store"
import { matchesTask } from "./task-model"

type SearchResult = { id: string; title: string; detail: string; choose: () => void }

export function WorkspaceCommandPalette() {
  const tasks = useTasksStore((state) => state.tasks)
  const standaloneNotes = useNotesStore((state) => state.notes)
  const notes = useMemo(() => buildNoteLibrary(standaloneNotes, tasks), [standaloneNotes, tasks])
  const { page, navigate, selectTask, setCommandPaletteOpen } = useWorkspaceNavigationStore.getState()
  const browsing = useTaskBrowsingStore.getState()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState(page === "Tasks" ? browsing.query : "")
  const term = query.trim().toLowerCase()
  const results: SearchResult[] = startupPages
    .filter((page) => page.toLowerCase().includes(term))
    .map((page) => ({ id: page, title: page, detail: "Page", choose: () => navigate(page) }))

  if (term) {
    if (page === "Tasks") results.unshift({
      id: "filter-tasks", title: `Filter tasks by “${query.trim()}”`, detail: "Current view",
      choose: () => browsing.setQuery(query.trim()),
    })
    let taskCount = 0
    for (const task of tasks) {
      if (!matchesTask(task, term)) continue
      results.push({ id: `task:${task.id}`, title: task.title, detail: `Task · ${task.project}`, choose: () => {
        navigate("Tasks")
        selectTask(task.id)
      } })
      if (++taskCount === 6) break
    }
    for (const note of notes.filter((note) => `${note.title} ${note.body}`.toLowerCase().includes(term)).slice(0, 6)) {
      results.push({ id: `note:${note.id}`, title: note.title.trim() || "Untitled note", detail: `Note · ${note.project}`, choose: () => {
        useNoteTabsStore.getState().openNote(note.id)
        navigate("Notes")
      } })
    }
  }

  function choose(result: SearchResult) {
    setCommandPaletteOpen(false)
    result.choose()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (results[0]) choose(results[0])
  }

  return <Dialog open onOpenChange={setCommandPaletteOpen}>
    <DialogContent initialFocus={input}>
      <DialogHeader><DialogTitle>Search or go to</DialogTitle><DialogDescription>{page === "Tasks" ? "Filter the current task view or find pages, tasks, and notes." : "Find workspace tools, tasks, and notes."}</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="grid min-w-0 gap-3">
        <Input ref={input} type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} aria-label="Search workspace" placeholder="Search…" />
        <div className="workspace-search-results" aria-label="Search results">
          {results.length ? results.map((result) => <Button key={result.id} variant="ghost" type="button" onClick={() => choose(result)}>
            <span>{result.title}</span><small>{result.detail}</small>
          </Button>) : <p className="text-sm text-muted-foreground">No matching results.</p>}
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
