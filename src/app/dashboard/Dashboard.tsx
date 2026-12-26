import { lazy, Suspense, useCallback, useEffect, useState, type CSSProperties } from "react"
import { useShallow } from "zustand/react/shallow"
import { AppSidebar } from "@/components/app-sidebar"
import { Button } from "@/components/ui/button"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { BookmarkPage } from "./bookmarks/bookmark-page"
import { CalendarPage } from "./calendar/calendar-page"
import { CalendarReminders } from "./calendar/calendar-reminders"
import { matchesShortcut } from "./settings/settings-model"
import { SettingsPage } from "./settings/settings-page"
import { WorkspaceSettingsRuntime } from "./settings/settings-runtime"
import { useSettingsStore } from "./settings/settings-store"
import { TaskBoard, TaskList } from "./task-board"
import { TaskCalendar } from "./task-calendar"
import { TaskDetails } from "./task-details"
import { TaskEditor } from "./task-editor"
import { newTaskFields } from "./task-seed"
import { TaskToolbar } from "./task-toolbar"
import { dateKey, type Status } from "./task-model"
import { relatedNoteId, type NoteDraft } from "./notes/note-model"
import { useNoteTabsStore } from "./stores/note-tabs-store"
import { useTaskBrowsingStore } from "./stores/task-browsing-store"
import { useTasksStore } from "./stores/tasks-store"
import { dockedDetailsQuery, useWorkspaceNavigationStore } from "./stores/workspace-navigation-store"
import { useWorkspaceStorageError } from "./stores/workspace-storage"
import { TodayPage } from "./today/today-page"
import { WorkspaceCommandPalette } from "./workspace-command-palette"
import { TaskAssistantPage } from "./workspace-pages"

const NotesWorkspace = lazy(() => import("./notes/notes-workspace"))
const sidebarStyle = { "--sidebar-width": "clamp(11.5rem, 15.2vw, 14.5rem)" } as CSSProperties

export default function Dashboard() {
  const { tasks, addTasks, updateTask, updateTaskFields, deleteTask: removeTask, toggleComplete, toggleCheck } = useTasksStore()
  const { view, filters, query } = useTaskBrowsingStore(useShallow(({ view, filters, query }) => ({ view, filters, query })))
  const sidebarOpen = useSettingsStore((state) => state.settings.sidebar === "expanded")
  const { sidebar: sidebarShortcut, todaySearch, notesSearch, bookmarkSearch } = useSettingsStore((state) => state.settings.shortcuts)
  const matchesSidebarShortcut = useCallback((event: KeyboardEvent) => matchesShortcut(event, sidebarShortcut), [sidebarShortcut])
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const { page, navigate, selectedId, selectTask, overlay, setOverlay, commandPaletteOpen, setCommandPaletteOpen, openPageSearch } = useWorkspaceNavigationStore(useShallow(
    ({ page, navigate, selectedId, selectTask, overlay, setOverlay, commandPaletteOpen, setCommandPaletteOpen, openPageSearch }) =>
      ({ page, navigate, selectedId, selectTask, overlay, setOverlay, commandPaletteOpen, setCommandPaletteOpen, openPageSearch }),
  ))
  const storageError = useWorkspaceStorageError()
  const [docked, setDocked] = useState(() => matchMedia(dockedDetailsQuery).matches)
  const [noteDrafts, setNoteDrafts] = useState<ReadonlyMap<string, NoteDraft>>(() => new Map())

  useEffect(() => {
    const media = matchMedia(dockedDetailsQuery)
    const handleResize = () => setDocked(media.matches)
    media.addEventListener("change", handleResize)
    return () => media.removeEventListener("change", handleResize)
  }, [])

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (matchesShortcut(event, todaySearch)) setCommandPaletteOpen(true)
      else if (matchesShortcut(event, notesSearch)) openPageSearch("Notes")
      else if (matchesShortcut(event, bookmarkSearch)) openPageSearch("Bookmarks")
      else return
      event.preventDefault()
    }
    window.addEventListener("keydown", handleShortcut)
    return () => window.removeEventListener("keydown", handleShortcut)
  }, [todaySearch, notesSearch, bookmarkSearch, setCommandPaletteOpen, openPageSearch])

  const selected = tasks.find((task) => task.id === selectedId)
  const deleteTask = overlay?.kind === "delete" ? tasks.find((task) => task.id === overlay.id) : undefined
  const term = query.trim().toLowerCase()
  const visible = tasks.filter((task) => (filters.project === "all" || task.project === filters.project)
    && (filters.priority === "all" || task.priority === filters.priority)
    && (filters.status === "all" || task.status === filters.status)
    && (!term || `${task.title} ${task.description} ${task.notes} ${task.checklist.map((item) => item.label).join(" ")}`.toLowerCase().includes(term)))
  const calendarDate = selected?.due || tasks.find((task) => task.due)?.due || dateKey(new Date())
  const closeDetails = () => selectTask(null)
  const closeOverlay = () => setOverlay(null)

  function addTask(status?: Status, due?: string) {
    const initial = newTaskFields(status ?? (page === "Tasks" && filters.status !== "all" ? filters.status : "inbox"), due)
    if (page === "Tasks") {
      if (filters.project !== "all") initial.project = filters.project
      if (filters.priority !== "all") initial.priority = filters.priority
    }
    setOverlay({ kind: "editor", initial })
  }

  const actions = { onSelect: selectTask, onComplete: toggleComplete, onCheck: toggleCheck }
  const details = selected && <TaskDetails key={selected.id} task={selected} onClose={closeDetails}
    onEdit={() => setOverlay({ kind: "editor", initial: selected, task: selected })}
    onDelete={() => setOverlay({ kind: "delete", id: selected.id })}
    onComplete={() => toggleComplete(selected.id)} onCheck={(id) => toggleCheck(selected.id, id)}
    onUpdate={(fields) => updateTaskFields(selected.id, fields)}
    onOpenNote={() => { useNoteTabsStore.getState().openNote(relatedNoteId(selected.id)); navigate("Notes") }}
    onNoteChange={(notes) => updateTask(selected.id, (task) => ({ ...task, notes }))}
    onBookmark={() => updateTask(selected.id, (task) => ({ ...task, bookmarked: !task.bookmarked }))} />

  return (
    <SidebarProvider className="task-workspace" style={sidebarStyle} open={sidebarOpen} matchesToggleShortcut={matchesSidebarShortcut} onOpenChange={(open) => updateSettings({ sidebar: open ? "expanded" : "collapsed" })}>
      <WorkspaceSettingsRuntime />
      <CalendarReminders />
      <AppSidebar page={page} onNavigate={navigate} />
      <SidebarInset className="workspace-main">
        {page === "Tasks" ? <>
          <TaskToolbar onAdd={() => addTask()} />
          <div className="workspace-content">
            {view === "Board" && <TaskBoard tasks={visible} selectedId={selectedId} onAdd={addTask} {...actions} />}
            {view === "List" && <TaskList tasks={visible} selectedId={selectedId} {...actions} />}
            {view === "Calendar" && <TaskCalendar tasks={visible} initialDate={calendarDate} selectedId={selectedId} onSelect={selectTask} onAdd={(date) => addTask(undefined, date)} />}
          </div>
        </> : page === "Today" ? (
          <TodayPage tasks={tasks} selectedId={selectedId} onSelect={selectTask} onComplete={toggleComplete} onAdd={(due) => addTask(undefined, due)} onNavigate={navigate} />
        ) : page === "Notes" ? (
          <Suspense fallback={<p className="workspace-content secondary-content" role="status">Loading notes…</p>}>
            <NotesWorkspace drafts={noteDrafts} setDrafts={setNoteDrafts} onOpenTask={(id) => { navigate("Tasks"); selectTask(id) }} />
          </Suspense>
        ) : page === "Calendar" ? (
          <CalendarPage tasks={tasks} selectedId={selectedId} onAdd={(due) => addTask(undefined, due)} {...actions} />
        ) : page === "Bookmarks" ? (
          <BookmarkPage tasks={tasks} selectedTaskId={selected?.id} onSelectTask={selectTask} />
        ) : page === "Settings" ? (
          <SettingsPage />
        ) : <TaskAssistantPage tasks={tasks} selectedId={selectedId} {...actions} />}
        {storageError && <p className="workspace-storage-error" role="status">This window can’t save changes locally. Keep it open to retain your edits.</p>}
      </SidebarInset>
      {commandPaletteOpen && <WorkspaceCommandPalette />}
      {docked ? details : selected && !overlay && (
        <Sheet open onOpenChange={(open) => { if (!open) closeDetails() }}>
          <SheetContent className="details-sheet" showCloseButton={false}>
            <SheetTitle className="sr-only">Task details</SheetTitle>
            <SheetDescription className="sr-only">View and update the selected task.</SheetDescription>
            {details}
          </SheetContent>
        </Sheet>
      )}
      {overlay?.kind === "editor" && <TaskEditor task={overlay.task} initial={overlay.initial} onClose={closeOverlay} onSave={(draft) => {
        const id = overlay.task?.id ?? crypto.randomUUID()
        if (overlay.task) updateTaskFields(id, draft)
        else addTasks({ ...draft, id, notes: "" })
        selectTask(id)
        closeOverlay()
      }} />}
      {deleteTask && <Sheet open onOpenChange={(open) => { if (!open) closeOverlay() }}>
        <SheetContent className="editor-sheet">
          <SheetHeader><SheetTitle>Delete task?</SheetTitle><SheetDescription>“{deleteTask.title}” and its checklist and notes will be removed.</SheetDescription></SheetHeader>
          <div className="delete-task-actions"><Button variant="outline" onClick={closeOverlay}>Cancel</Button><Button variant="destructive" onClick={() => { removeTask(deleteTask.id); closeDetails(); closeOverlay() }}>Delete task</Button></div>
        </SheetContent>
      </Sheet>}
    </SidebarProvider>
  )
}
