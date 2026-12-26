import { BookmarkIcon, CalendarDaysIcon, Columns2Icon, EllipsisIcon, ExternalLinkIcon, FileTextIcon, FlagIcon, ListIcon, PencilIcon, SquareCheckIcon, Trash2Icon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { DueDatePicker } from "./due-date-picker"
import { formatWorkspaceDate } from "./settings/settings-model"
import { useSettingsStore } from "./settings/settings-store"
import { ChecklistRows, ChoiceMenu, TaskCheck } from "./task-controls"
import { dateFromKey, lanes, priorities, projects, type Task, type TaskFields } from "./task-model"

const projectOptions = projects.map((value) => ({ value, label: value }))
const priorityOptions = priorities.map((value) => ({ value, label: value }))
const statusOptions = lanes.map(({ id, label }) => ({ value: id, label }))

export function TaskDetails({ task, onClose, onEdit, onDelete, onComplete, onCheck, onUpdate, onOpenNote, onNoteChange, onBookmark }: {
  task: Task
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
  onComplete: () => void
  onCheck: (id: string) => void
  onUpdate: (fields: Partial<TaskFields>) => void
  onOpenNote: () => void
  onNoteChange: (value: string) => void
  onBookmark: () => void
}) {
  const complete = task.status === "done"
  const checked = task.checklist.filter((item) => item.checked).length
  const dateFormat = useSettingsStore(({ settings }) => settings.dateFormat)

  return (
    <aside className="task-details" aria-labelledby="task-detail-title">
      <div className="detail-actions">
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Task actions" render={<Button variant="ghost" size="icon-sm" />}><EllipsisIcon /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onEdit}><PencilIcon />Edit task</DropdownMenuItem>
            <DropdownMenuItem onClick={onBookmark}><BookmarkIcon />{task.bookmarked ? "Remove bookmark" : "Bookmark task"}</DropdownMenuItem>
            <DropdownMenuItem onClick={onDelete} variant="destructive"><Trash2Icon />Delete task</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon-sm" aria-label="Close task details" onClick={onClose}><XIcon /></Button>
      </div>
      <div className="detail-body">
        <ChoiceMenu label="Task project" className="detail-project" options={projectOptions} value={task.project} onChange={(project) => onUpdate({ project })} />
        <div className="detail-title">
          <TaskCheck checked={complete} label={`${complete ? "Reopen" : "Complete"} ${task.title}`} onChange={onComplete} />
          <h2 id="task-detail-title" data-done={complete}>{task.title}</h2>
        </div>
        {task.description && <p className="detail-description">{task.description}</p>}
        <dl className="detail-fields">
          <div><dt><CalendarDaysIcon />Due date</dt><dd><DueDatePicker className="task-control" value={task.due} onChange={(due) => onUpdate({ due })} /></dd></div>
          <div><dt><FlagIcon />Priority</dt><dd data-priority={task.priority}><ChoiceMenu label="Task priority" value={task.priority} options={priorityOptions} onChange={(priority) => onUpdate({ priority })}><FlagIcon /></ChoiceMenu></dd></div>
          <div><dt><Columns2Icon />Status</dt><dd><ChoiceMenu label="Task status" value={task.status} options={statusOptions} onChange={(status) => onUpdate({ status })} /></dd></div>
        </dl>
        {task.checklist.length > 0 && (
          <details className="detail-section detail-checklist" open>
            <summary><SquareCheckIcon />Checklist <span>{checked} / {task.checklist.length}</span></summary>
            <ChecklistRows items={task.checklist} onToggle={onCheck} />
          </details>
        )}
        {task.relatedNote && (
          <section className="detail-section">
            <h3><FileTextIcon />Related note</h3>
            <button type="button" className="related-note" onClick={onOpenNote}>
              <FileTextIcon />
              <span><strong>{task.relatedNote.title}</strong><small>Notes · Updated {formatWorkspaceDate(dateFromKey(task.relatedNote.updated), dateFormat)}</small></span>
              <ExternalLinkIcon className="related-note-link" />
            </button>
          </section>
        )}
        <section className="detail-section">
          <h3><ListIcon /><label htmlFor="task-notes">Notes</label></h3>
          <textarea id="task-notes" className="task-textarea" placeholder="Add a note…" value={task.notes} onChange={(event) => onNoteChange(event.currentTarget.value)} />
        </section>
      </div>
    </aside>
  )
}
