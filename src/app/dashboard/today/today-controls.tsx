import { CalendarDaysIcon, ChevronDownIcon, FileTextIcon, PlusIcon, SearchIcon, SquareCheckIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import type { LibraryNote } from "../notes/note-model"
import { matchesShortcut, shortcutLabels } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import type { Task, WorkspacePage } from "../task-model"

type SearchResult = { id: string; title: string; detail: string; choose: () => void }
const destinations = ["Tasks", "Notes", "Calendar", "Bookmarks", "Settings", "Task Assistant"] as const

export function TodaySearch({ tasks, notes, onNavigate, onSelectTask, onOpenNote }: {
  tasks: readonly Task[]; notes: readonly LibraryNote[]; onNavigate: (page: WorkspacePage) => void; onSelectTask: (id: string) => void; onOpenNote: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const binding = useSettingsStore(({ settings }) => settings.shortcuts.todaySearch)
  const shortcut = shortcutLabels(binding)

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (!matchesShortcut(event, binding)) return
      event.preventDefault()
      setOpen(true)
    }
    window.addEventListener("keydown", handleShortcut)
    return () => window.removeEventListener("keydown", handleShortcut)
  }, [binding])

  const term = query.trim().toLowerCase()
  const results: SearchResult[] = []
  if (open) {
    for (const page of destinations) {
      if (page.toLowerCase().includes(term)) results.push({ id: page, title: page, detail: "Page", choose: () => onNavigate(page) })
    }
    if (term) {
      for (const task of tasks.filter((task) => `${task.title} ${task.description}`.toLowerCase().includes(term)).slice(0, 6)) {
        results.push({ id: `task:${task.id}`, title: task.title, detail: `Task · ${task.project}`, choose: () => onSelectTask(task.id) })
      }
      for (const note of notes.filter((note) => `${note.title} ${note.body}`.toLowerCase().includes(term)).slice(0, 6)) {
        results.push({ id: `note:${note.id}`, title: note.title.trim() || "Untitled note", detail: `Note · ${note.project}`, choose: () => onOpenNote(note.id) })
      }
    }
  }

  function choose(result: SearchResult) {
    setOpen(false)
    setQuery("")
    result.choose()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (results[0]) choose(results[0])
  }

  return (
    <>
      <Button variant="outline" className="today-search-button" aria-label="Search or go to" aria-keyshortcuts={shortcut.aria} onClick={() => setOpen(true)}>
        <SearchIcon /><span>Search or go to…</span><kbd>{shortcut.visible}</kbd>
      </Button>
      {open && <Dialog open onOpenChange={(next) => { if (!next) { setOpen(false); setQuery("") } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Search or go to</DialogTitle><DialogDescription>Find tasks, notes, or workspace pages.</DialogDescription></DialogHeader>
          <form onSubmit={submit} className="grid min-w-0 gap-3">
            <Input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} aria-label="Search workspace" placeholder="Search…" />
            <div className="today-search-results" aria-label="Search results">
              {results.length ? results.map((result) => <Button key={result.id} variant="ghost" type="button" onClick={() => choose(result)}>
                <span>{result.title}</span><small>{result.detail}</small>
              </Button>) : <p className="today-empty">No matching results.</p>}
            </div>
          </form>
        </DialogContent>
      </Dialog>}
    </>
  )
}

export function TodayNewMenu({ onTask, onNote, onBlock }: { onTask: () => void; onNote: () => void; onBlock: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="New" render={<Button />}><PlusIcon />New<ChevronDownIcon /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onTask}><SquareCheckIcon />New task</DropdownMenuItem>
        <DropdownMenuItem onClick={onNote}><FileTextIcon />New note</DropdownMenuItem>
        <DropdownMenuItem onClick={onBlock}><CalendarDaysIcon />New time block</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
