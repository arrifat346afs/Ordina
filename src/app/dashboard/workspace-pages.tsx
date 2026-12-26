import { BookmarkIcon, CalendarDaysIcon, PlusIcon, SettingsIcon, SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TaskList } from "./task-board"
import { TaskCalendar } from "./task-calendar"
import { ChoiceMenu } from "./task-controls"
import { dateKey, views, type Task, type TaskView, type WorkspacePage } from "./task-model"
import { WorkspaceHeading } from "./workspace-heading"

const pageIcons = { Today: CalendarDaysIcon, Calendar: CalendarDaysIcon, Bookmarks: BookmarkIcon, Settings: SettingsIcon, "Task Assistant": SparklesIcon }
const viewOptions = views.map((value) => ({ value, label: value }))

export function WorkspacePageContent({ page, tasks, selectedId, calendarDate, defaultView, onSetDefaultView, onAdd, onSelect, onComplete }: {
  page: Exclude<WorkspacePage, "Tasks" | "Notes">
  tasks: readonly Task[]
  selectedId: string | null
  calendarDate: string
  defaultView: TaskView
  onSetDefaultView: (view: TaskView) => void
  onAdd: (due?: string) => void
  onSelect: (id: string) => void
  onComplete: (id: string) => void
}) {
  const Icon = pageIcons[page]
  const today = dateKey(new Date())
  const listProps = { selectedId, onSelect, onComplete }

  return (
    <>
      <header className="workspace-toolbar">
        <WorkspaceHeading title={page} icon={Icon}>
          {(page === "Today" || page === "Calendar") && <Button className="task-control" size="sm" onClick={() => onAdd(page === "Today" ? today : undefined)}><PlusIcon />New task</Button>}
        </WorkspaceHeading>
      </header>
      <div className="workspace-content secondary-content">
        {page === "Today" && <TaskList {...listProps} tasks={tasks.filter((task) => task.due === today)} empty="No tasks are due today." />}
        {page === "Calendar" && <TaskCalendar tasks={tasks} initialDate={calendarDate} selectedId={selectedId} onSelect={onSelect} onAdd={onAdd} />}
        {page === "Bookmarks" && <TaskList {...listProps} tasks={tasks.filter((task) => task.bookmarked)} empty="No bookmarks yet. Bookmark a task from its details menu." />}
        {page === "Settings" && (
          <section className="workspace-box">
            <h2>Tasks</h2>
            <p>Choose which view opens by default.</p>
            <ChoiceMenu label="Default task view" value={defaultView} options={viewOptions} onChange={onSetDefaultView} />
          </section>
        )}
        {page === "Task Assistant" && <TaskAssistant tasks={tasks} today={today} {...listProps} />}
      </div>
    </>
  )
}

function TaskAssistant({ tasks, today, ...listProps }: { tasks: readonly Task[]; today: string } & Pick<Parameters<typeof TaskList>[0], "selectedId" | "onSelect" | "onComplete">) {
  const attention = tasks.filter((task) => task.status !== "done" && ((task.due && task.due <= today) || task.priority === "High"))
  attention.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"))
  return <section className="workspace-box"><h2>Needs attention</h2><p>Open tasks that are due today, overdue, or high priority. Sorted by due date.</p><TaskList {...listProps} tasks={attention} empty="Nothing needs attention right now." /></section>
}
