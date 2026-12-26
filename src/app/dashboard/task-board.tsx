import { BookmarkIcon, FileTextIcon, PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ChecklistRows, DueBadge, ProjectBadge, TaskCheck } from "./task-controls"
import { lanes, type Status, type Task } from "./task-model"

export type TaskActions = {
  onSelect: (id: string) => void
  onComplete: (id: string) => void
  onCheck: (id: string, itemId: string) => void
}

type TaskItemProps = TaskActions & { task: Task; selected: boolean }

function TaskCard({ task, selected, onSelect, onComplete, onCheck }: TaskItemProps) {
  const complete = task.status === "done"
  const checked = task.checklist.filter((item) => item.checked).length
  const progress = task.checklist.length ? Math.round(100 * checked / task.checklist.length) : 0
  const limit = task.status === "progress" ? 3 : 2
  const extra = task.checklist.length - limit

  return (
    <Card className="task-card cursor-pointer" data-selected={selected} onClick={(event) => {
      if (event.target instanceof Element && !event.target.closest("button, label")) onSelect(task.id)
    }}>
      <div className="task-card-title">
        <TaskCheck checked={complete} label={`${complete ? "Reopen" : "Complete"} ${task.title}`} onChange={() => onComplete(task.id)} />
        <button type="button" className="task-title-link" data-done={complete} aria-pressed={selected} onClick={() => onSelect(task.id)}>{task.title}</button>
      </div>
      <div className="task-card-content">
        <div className="task-card-meta">
          <ProjectBadge project={task.project} />
          {task.due ? <DueBadge due={task.due} /> : task.relatedNote ? <FileTextIcon aria-label="Has a related note" /> : task.bookmarked ? <BookmarkIcon aria-label="Bookmarked" /> : null}
        </div>
        {task.status === "progress" && task.checklist.length > 0 && (
          <div className="card-progress"><progress aria-label={`${task.title} checklist progress`} max={100} value={progress} /><span>{progress}%</span></div>
        )}
        {task.checklist.length > 0 && <ChecklistRows items={task.checklist.slice(0, limit)} onToggle={(id) => onCheck(task.id, id)} />}
        {extra > 0 && <button type="button" className="task-more" aria-label={`Show ${extra} more checklist items for ${task.title}`} onClick={() => onSelect(task.id)}>+ {extra} more</button>}
      </div>
    </Card>
  )
}

export function TaskBoard({ tasks, selectedId, onAdd, ...actions }: TaskActions & {
  tasks: readonly Task[]
  selectedId: string | null
  onAdd: (status: Status) => void
}) {
  const groups: Record<Status, Task[]> = { inbox: [], planned: [], progress: [], done: [] }
  for (const task of tasks) groups[task.status].push(task)

  return (
    <div className="board-scroll" tabIndex={0} role="region" aria-label="Task board">
      <div className="task-board">
        {lanes.map(({ id, label, description, icon: Icon }) => (
          <section key={id} className="board-lane" aria-labelledby={`lane-${id}`}>
            <header className="board-lane-heading">
              <h2 id={`lane-${id}`}><Icon />{label}<span>{groups[id].length}</span></h2>
              <p>{description}</p>
            </header>
            <div className="board-lane-cards">
              {groups[id].map((task) => <TaskCard key={task.id} task={task} selected={selectedId === task.id} {...actions} />)}
            </div>
            <Button variant="ghost" className="lane-add" aria-label={`Add task to ${label}`} onClick={() => onAdd(id)}><PlusIcon /> Add task</Button>
          </section>
        ))}
      </div>
    </div>
  )
}

export function TaskList({ tasks, selectedId, onSelect, onComplete, empty = "No tasks match this view." }: Pick<TaskActions, "onSelect" | "onComplete"> & {
  tasks: readonly Task[]
  selectedId: string | null
  empty?: string
}) {
  if (!tasks.length) return <p className="workspace-empty">{empty}</p>
  return (
    <ul className="task-list" aria-label="Tasks">
      {tasks.map((task) => (
        <li key={task.id} data-selected={selectedId === task.id}>
          <TaskCheck checked={task.status === "done"} label={`${task.status === "done" ? "Reopen" : "Complete"} ${task.title}`} onChange={() => onComplete(task.id)} />
          <button type="button" className="task-title-link" data-done={task.status === "done"} aria-pressed={selectedId === task.id} onClick={() => onSelect(task.id)}>{task.title}</button>
          <ProjectBadge project={task.project} />
          <span className="task-list-status">{lanes.find((lane) => lane.id === task.status)?.label}</span>
          {task.due && <DueBadge due={task.due} />}
        </li>
      ))}
    </ul>
  )
}
