import { BellIcon, CalendarDaysIcon, EllipsisIcon, PlusIcon, Repeat2Icon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { TaskCheck } from "../task-controls"
import type { Task } from "../task-model"
import { formatEventRange, type CalendarTimeFormat } from "./calendar-format"
import { occurrenceKey, type EventOccurrence } from "./calendar-model"

export type CalendarEntry = { kind: "task"; task: Task } | { kind: "event"; event: EventOccurrence }

export function CalendarInspector({ day, label, events, tasks, timeFormat, selectedId, onOpen, onMove, onRemove, onComplete, onAdd, onNewEvent }: {
  day: string; label: string; events: readonly EventOccurrence[]; tasks: readonly Task[]; timeFormat: CalendarTimeFormat; selectedId: string | null
  onOpen: (entry: CalendarEntry) => void; onMove: (entry: CalendarEntry) => void; onRemove: (event: EventOccurrence) => void
  onComplete: (id: string) => void; onAdd: (day: string) => void; onNewEvent: () => void
}) {
  return <aside className="schedule-inspector" aria-labelledby="schedule-inspector-title">
    <div className="schedule-inspector-heading">
      <CalendarDaysIcon aria-hidden="true" />
      <div><h2 id="schedule-inspector-title"><time dateTime={day}>{label}</time></h2><p>{events.length} {events.length === 1 ? "event" : "events"} · {tasks.length} {tasks.length === 1 ? "task" : "tasks"}</p></div>
    </div>
    <section className="schedule-inspector-group" aria-labelledby="schedule-events-title">
      <div className="schedule-section-heading"><h3 id="schedule-events-title">Events</h3><Button variant="ghost" size="icon-sm" onClick={onNewEvent} aria-label="Add event on the selected date"><PlusIcon /></Button></div>
      {events.length ? <ul className="schedule-inspector-list">{events.map((event) => {
        const { block } = event
        const entry = { kind: "event", event } as const
        return <li key={occurrenceKey(event)}>
          <span className="schedule-event-icon" data-calendar-color={block.color ?? "neutral"}><CalendarDaysIcon aria-hidden="true" /></span>
          <div className="schedule-inspector-copy">
            <button className="task-title-link" type="button" onClick={() => onOpen(entry)}>{block.title}</button>
            <p>{formatEventRange(event, timeFormat)}{block.project && ` · ${block.project}`}</p>
            {(block.repeat || block.reminder !== undefined) && <p className="schedule-event-meta">
              {block.repeat && <span className="capitalize"><Repeat2Icon />{block.repeat}</span>}{block.reminder !== undefined && <span><BellIcon />Reminder</span>}
            </p>}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`Actions for ${block.title}`} render={<Button variant="ghost" size="icon-sm" />}><EllipsisIcon /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onOpen(entry)}>{block.repeat ? "Edit series" : "Edit event"}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onMove(entry)}>{block.repeat ? "Move this occurrence" : "Move event"}</DropdownMenuItem>
              {block.repeat && <DropdownMenuItem variant="destructive" onClick={() => onRemove(event)}>Remove this occurrence</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      })}</ul> : <p className="schedule-inspector-empty">No events scheduled.</p>}
    </section>
    <section className="schedule-inspector-group" aria-labelledby="schedule-tasks-title">
      <div className="schedule-section-heading"><h3 id="schedule-tasks-title">Tasks due</h3><Button variant="ghost" size="icon-sm" onClick={() => onAdd(day)} aria-label="Add task on the selected date"><PlusIcon /></Button></div>
      {tasks.length ? <ul className="schedule-inspector-list">{tasks.map((task) => {
        const entry = { kind: "task", task } as const
        return <li key={task.id} data-selected={selectedId === task.id}>
          <TaskCheck checked={task.status === "done"} label={`${task.status === "done" ? "Reopen" : "Complete"} ${task.title}`} onChange={() => onComplete(task.id)} />
          <div className="schedule-inspector-copy">
            <button className="task-title-link" type="button" data-done={task.status === "done"} aria-pressed={selectedId === task.id} onClick={() => onOpen(entry)}>{task.title}</button>
            <p>{task.project} <Badge variant={task.priority === "High" ? "destructive" : "secondary"}>{task.priority}</Badge></p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`Actions for ${task.title}`} render={<Button variant="ghost" size="icon-sm" />}><EllipsisIcon /></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuItem onClick={() => onMove(entry)}>Move deadline</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
        </li>
      })}</ul> : <p className="schedule-inspector-empty">No tasks are due.</p>}
    </section>
  </aside>
}
