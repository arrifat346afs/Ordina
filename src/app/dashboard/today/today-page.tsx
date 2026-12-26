import { ArrowRightIcon, CalendarCheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, FileTextIcon, FolderIcon, LayersIcon, PlusIcon } from "lucide-react"
import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { CalendarEventEditor } from "../calendar/calendar-event-editor"
import { formatEventMinute } from "../calendar/calendar-format"
import { calendarOccurrences } from "../calendar/calendar-model"
import { buildNoteLibrary, formatNoteUpdated } from "../notes/note-model"
import { formatWorkspaceDate } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useNoteTabsStore } from "../stores/note-tabs-store"
import { useNotesStore } from "../stores/notes-store"
import { useTaskBrowsingStore } from "../stores/task-browsing-store"
import { useTimeBlocksStore } from "../stores/time-blocks-store"
import { TaskCheck } from "../task-controls"
import { dateFromKey, dateKey, priorities, type Project, type Task, type WorkspacePage } from "../task-model"
import { WorkspaceHeading } from "../workspace-heading"
import { DayTimeline } from "./day-timeline"
import { TodayNewMenu, TodaySearch } from "./today-controls"
import { offsetDay, weekDays, type TimeBlock } from "./today-model"

const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" })
const dayOfMonth = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" })

export function TodayPage({ tasks, selectedId, onSelect, onComplete, onAdd, onNavigate }: {
  tasks: readonly Task[]; selectedId: string | null; onSelect: (id: string) => void; onComplete: (id: string) => void; onAdd: (day: string) => void; onNavigate: (page: WorkspacePage) => void
}) {
  const today = dateKey(new Date())
  const [day, setDay] = useState(today)
  const [editing, setEditing] = useState<TimeBlock | "new" | null>(null)
  const { firstDayOfWeek, dateFormat, timeFormat } = useSettingsStore((state) => state.settings)
  const standaloneNotes = useNotesStore((state) => state.notes)
  const allBlocks = useTimeBlocksStore((state) => state.blocks)
  const notes = useMemo(() => buildNoteLibrary(standaloneNotes, tasks), [standaloneNotes, tasks])
  const projects = useMemo(() => {
    const groups = new Map<Project, { name: Project; total: number; done: number }>()
    for (const task of tasks) {
      const group = groups.get(task.project) ?? { name: task.project, total: 0, done: 0 }
      group.total++
      if (task.status === "done") group.done++
      groups.set(task.project, group)
    }
    return [...groups.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, 3)
  }, [tasks])
  const dueTasks = tasks.filter((task) => task.due === day).sort((a, b) => Number(a.status === "done") - Number(b.status === "done")
    || priorities.indexOf(b.priority) - priorities.indexOf(a.priority))
  const blocks = useMemo(() => calendarOccurrences(allBlocks, [day]).get(day) ?? [], [allBlocks, day])
  const projectCount = new Set(dueTasks.map(({ project }) => project)).size
  const highlights = blocks.length ? blocks.slice(0, 3).map(({ block, scheduledDate, start }) => ({
    id: `${block.id}/${scheduledDate}`,
    title: block.allDay ? `${block.title} · All day` : `${block.title} at ${formatEventMinute(start, timeFormat)}`,
  })) : dueTasks.filter(({ status }) => status !== "done").slice(0, 3)

  function openNote(id: string) {
    useNoteTabsStore.getState().openNote(id)
    onNavigate("Notes")
  }

  function openProjects(project: Project | "all") {
    const browsing = useTaskBrowsingStore.getState()
    browsing.updateFilters({ project, priority: "all", status: "all" })
    browsing.setSearchOpen(false)
    onNavigate("Tasks")
  }

  return (
    <div className="today-workspace">
      <header className="workspace-toolbar today-header">
        <WorkspaceHeading title="Today" subtitle={<time dateTime={day}>{formatWorkspaceDate(dateFromKey(day), dateFormat, { weekday: "long", month: "long", day: "numeric" })}</time>}>
          <TodaySearch tasks={tasks} notes={notes} onNavigate={onNavigate} onSelectTask={onSelect} onOpenNote={openNote} />
          <TodayNewMenu onTask={() => onAdd(day)} onNote={() => openNote(useNotesStore.getState().addNote("Personal"))} onBlock={() => setEditing("new")} />
        </WorkspaceHeading>
      </header>
      <div className="workspace-content today-content">
        <div className="today-row">
          <Card className="today-summary" aria-labelledby="today-summary-title">
            <div className="today-summary-lead"><span className="today-icon-tile"><CalendarCheckIcon /></span><div><h2 id="today-summary-title">Day summary</h2><p>{dueTasks.length} {dueTasks.length === 1 ? "task" : "tasks"} · {blocks.length} {blocks.length === 1 ? "event" : "events"} · {projectCount} {projectCount === 1 ? "project" : "projects"}</p></div></div>
            {highlights.length ? <ul className="today-highlights">{highlights.map(({ id, title }) => <li key={id}>{title}</li>)}</ul> : <p className="today-highlights">Nothing scheduled for this day.</p>}
          </Card>
          <Card className="today-week" role="group" aria-label="Browse week">
            <Button size="icon-sm" variant="ghost" aria-label="Previous week" onClick={() => setDay(offsetDay(day, -7))}><ChevronLeftIcon /></Button>
            <div className="today-week-days">
              {weekDays(day, firstDayOfWeek).map((key) => {
                const date = dateFromKey(key)
                return <Button key={key} variant={day === key ? "default" : "ghost"} aria-pressed={day === key} aria-current={key === today ? "date" : undefined} aria-label={formatWorkspaceDate(date, dateFormat, { dateStyle: "full" })} onClick={() => setDay(key)}>
                  <span>{weekday.format(date)}</span><small>{dayOfMonth.format(date)}</small>
                </Button>
              })}
            </div>
            <Button size="icon-sm" variant="ghost" aria-label="Next week" onClick={() => setDay(offsetDay(day, 7))}><ChevronRightIcon /></Button>
            {day !== today && <Button size="sm" variant="ghost" className="today-week-reset" onClick={() => setDay(today)}>Back to today</Button>}
          </Card>
        </div>
        <div className="today-row">
          <Card className="today-panel" aria-labelledby="today-tasks-title">
            <div className="today-panel-heading"><CircleCheckIcon /><h2 id="today-tasks-title">{day === today ? "Today’s tasks" : "Tasks due this day"}</h2><Button size="sm" variant="outline" onClick={() => onAdd(day)}><PlusIcon />Add task</Button></div>
            {dueTasks.length ? <ul className="today-list">
              {dueTasks.map((task) => <li key={task.id} className="today-task-row">
                <TaskCheck checked={task.status === "done"} label={`${task.status === "done" ? "Reopen" : "Complete"} ${task.title}`} onChange={() => onComplete(task.id)} />
                <button type="button" className="task-title-link" data-done={task.status === "done"} aria-pressed={selectedId === task.id} onClick={() => onSelect(task.id)}>{task.title}</button>
                <Badge variant={task.priority === "High" ? "destructive" : "secondary"}>{task.priority}</Badge>
                <span className="today-task-date">{day === today ? "Due today" : formatWorkspaceDate(dateFromKey(day), dateFormat, { month: "short", day: "numeric" })}</span>
              </li>)}
            </ul> : <p className="today-empty">{day === today ? "No tasks are due today." : "No tasks are due on this day."}</p>}
          </Card>
          <DayTimeline blocks={blocks} timeFormat={timeFormat} onAdd={() => setEditing("new")} onEdit={setEditing} />
        </div>
        <div className="today-row today-row-bottom">
          <Card className="today-panel" aria-labelledby="today-recent-notes-title">
            <div className="today-panel-heading"><FileTextIcon /><h2 id="today-recent-notes-title">Recent notes</h2><Button size="sm" variant="ghost" aria-label="View all notes" onClick={() => onNavigate("Notes")}>View all <ArrowRightIcon /></Button></div>
            {notes.length ? <ul className="today-list">
              {notes.slice(0, 3).map((note) => <li key={note.id}><button type="button" className="today-overview-row" onClick={() => openNote(note.id)}>
                <span className="today-icon-tile"><FileTextIcon /></span><span className="today-overview-copy"><strong>{note.title.trim() || "Untitled note"}</strong><small>{note.body.trim().replace(/\s+/g, " ") || "No content yet"}</small></span>
                <small className="today-note-date">{note.updated ? <time dateTime={note.updated}>{formatNoteUpdated(note.updated, dateFormat, timeFormat)}</time> : note.project}</small>
              </button></li>)}
            </ul> : <p className="today-empty">No notes yet.</p>}
          </Card>
          <Card className="today-panel" aria-labelledby="today-projects-title">
            <div className="today-panel-heading"><LayersIcon /><h2 id="today-projects-title">Projects</h2><Button size="sm" variant="ghost" aria-label="View all project tasks" onClick={() => openProjects("all")}>View all <ArrowRightIcon /></Button></div>
            {projects.length ? <ul className="today-list">
              {projects.map(({ name, total, done }) => <li key={name}><button type="button" className="today-overview-row" onClick={() => openProjects(name)}>
                <span className="today-icon-tile"><FolderIcon /></span><strong className="today-project-name">{name}</strong>
                <span className="today-project-progress"><progress aria-label={`${name} completion`} max={total} value={done} /><small>{Math.round(done / total * 100)}%</small></span>
              </button></li>)}
            </ul> : <p className="today-empty">No projects with tasks yet.</p>}
          </Card>
        </div>
      </div>
      {editing && <CalendarEventEditor day={day} block={editing === "new" ? undefined : editing} kind="time block" onSave={(date) => { if (editing === "new" || editing.date !== date) setDay(date) }} onClose={() => setEditing(null)} />}
    </div>
  )
}
