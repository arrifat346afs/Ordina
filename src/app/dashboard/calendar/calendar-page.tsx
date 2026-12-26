import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, SquareCheckIcon } from "lucide-react"
import { useMemo, useRef, useState, type CSSProperties, type DragEvent, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatWorkspaceDate } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useTasksStore } from "../stores/tasks-store"
import { useTimeBlocksStore } from "../stores/time-blocks-store"
import { dateFromKey, dateKey, type Task } from "../task-model"
import type { TimeBlock } from "../today/today-model"
import { WorkspaceHeading } from "../workspace-heading"
import { CalendarEventEditor, CalendarTimeField } from "./calendar-event-editor"
import { formatEventMinute, formatEventRange, type CalendarTimeFormat } from "./calendar-format"
import { CalendarGrid, type DropTarget } from "./calendar-grid"
import { CalendarInspector, type CalendarEntry } from "./calendar-inspector"
import { calendarOccurrences, occurrenceKey, offsetCalendar, visibleDays, type CalendarView, type EventOccurrence } from "./calendar-model"
import "./calendar.css"

const views: readonly CalendarView[] = ["Month", "Week", "Day"]
const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
const dragType = "application/x-ordina-calendar"

export function CalendarPage({ tasks, selectedId, onSelect, onComplete, onAdd }: {
  tasks: readonly Task[]; selectedId: string | null; onSelect: (id: string) => void; onComplete: (id: string) => void; onAdd: (due?: string) => void
}) {
  const today = dateKey(new Date())
  const [day, setDay] = useState(today)
  const [view, setView] = useState<CalendarView>("Month")
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [editor, setEditor] = useState<{ day: string; block?: TimeBlock; initialStart?: number } | null>(null)
  const [moving, setMoving] = useState<CalendarEntry | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const [message, setMessage] = useState("")
  const dragging = useRef<CalendarEntry | null>(null)
  const { firstDayOfWeek, dateFormat, timeFormat } = useSettingsStore((state) => state.settings)
  const blocks = useTimeBlocksStore((state) => state.blocks)
  const days = useMemo(() => visibleDays(day, view, firstDayOfWeek), [day, view, firstDayOfWeek])
  const events = useMemo(() => calendarOccurrences(blocks, days), [blocks, days])
  const scheduledTasks = useMemo(() => {
    const dates = new Set(days)
    const byDay = new Map<string, Task[]>()
    for (const task of tasks) {
      if (!dates.has(task.due)) continue
      const group = byDay.get(task.due)
      if (group) group.push(task)
      else byDay.set(task.due, [task])
    }
    for (const group of byDay.values()) group.sort((a, b) => Number(a.status === "done") - Number(b.status === "done"))
    return byDay
  }, [days, tasks])

  function dayLabel(date: string) {
    return formatWorkspaceDate(dateFromKey(date), dateFormat, { dateStyle: "full" })
  }

  function shortLabel(date: string) {
    return formatWorkspaceDate(dateFromKey(date), dateFormat, { month: "short", day: "numeric", year: "numeric" })
  }

  const period = view === "Month" ? monthLabel.format(dateFromKey(day)) : view === "Week" ? `${shortLabel(days[0])} – ${shortLabel(days[6])}` : dayLabel(day)

  function open(entry: CalendarEntry) {
    if (entry.kind === "event") {
      setDay(entry.event.date)
      setEditor({ day: entry.event.date, block: entry.event.block })
    } else {
      setDay(entry.task.due)
      onSelect(entry.task.id)
    }
  }

  function move(entry: CalendarEntry, date: string, start?: number) {
    if (entry.kind === "task") {
      if (date === entry.task.due) return
      useTasksStore.getState().updateTaskFields(entry.task.id, { due: date })
      setMessage(`Moved deadline for ${entry.task.title} to ${dayLabel(date)}.`)
    } else {
      const { block, scheduledDate } = entry.event
      if (entry.event.date === date && (start === undefined || start === entry.event.start)) return
      useTimeBlocksStore.getState().moveBlock(block.id, scheduledDate, date, start)
      setMessage(`Moved ${block.title} to ${dayLabel(date)}${start === undefined ? "" : ` at ${formatEventMinute(start, timeFormat)}`}.`)
    }
    setDay(date)
  }

  function startDrag(event: DragEvent<HTMLButtonElement>, entry: CalendarEntry) {
    dragging.current = entry
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData(dragType, "move")
  }

  function stopDrag() {
    dragging.current = null
    setDropTarget(null)
  }

  function destination(entry: CalendarEntry, start?: number) {
    if (start === undefined || entry.kind !== "event" || entry.event.block.allDay) return undefined
    return Math.min(start, 1440 - (entry.event.end - entry.event.start))
  }

  function dragOver(event: DragEvent<HTMLElement>, date: string, start?: number) {
    const entry = dragging.current
    if (!entry || !event.dataTransfer.types.includes(dragType)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    const minute = destination(entry, start)
    setDropTarget((current) => current?.date === date && current.start === minute ? current : { date, start: minute })
  }

  function drop(event: DragEvent<HTMLElement>, date: string, start?: number) {
    const entry = dragging.current
    if (!entry || !event.dataTransfer.types.includes(dragType)) return
    event.preventDefault()
    stopDrag()
    move(entry, date, destination(entry, start))
  }

  function dragLeave(event: DragEvent<HTMLElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(null)
  }

  function renderEvent(event: EventOccurrence, style?: CSSProperties) {
    const { block } = event
    const entry = { kind: "event", event } as const
    const timing = formatEventRange(event, timeFormat)
    return <button key={occurrenceKey(event)} type="button" draggable className="schedule-entry" data-calendar-color={block.color ?? "neutral"} data-timed={!!style} style={style}
      title={`${block.title} · ${timing}`} aria-label={`${block.title}, ${timing}`} onClick={() => open(entry)} onDragStart={(action) => startDrag(action, entry)} onDragEnd={stopDrag}>
      {style ? <span className="schedule-entry-time">{formatEventMinute(event.start, timeFormat)}</span> : <span className="schedule-entry-dot" />}
      <strong>{block.title}</strong>
    </button>
  }

  function renderTask(task: Task) {
    const entry = { kind: "task", task } as const
    return <button key={`task/${task.id}`} type="button" draggable className="schedule-entry schedule-task" data-done={task.status === "done"} aria-pressed={selectedId === task.id}
      title={`${task.title} · Task deadline`} aria-label={`${task.title}, task deadline`} onClick={() => open(entry)} onDragStart={(event) => startDrag(event, entry)} onDragEnd={stopDrag}>
      <SquareCheckIcon aria-hidden="true" /><strong>{task.title}</strong>
    </button>
  }

  return (
    <div className="schedule-page">
      <header className="workspace-toolbar">
        <WorkspaceHeading title="Calendar" icon={CalendarDaysIcon}>
          <Button size="sm" onClick={() => setEditor({ day })}><PlusIcon />New event</Button>
        </WorkspaceHeading>
      </header>
      <div className="workspace-content schedule-content">
        <div className="schedule-toolbar">
          <div className="schedule-navigation" role="group" aria-label="Navigate calendar">
            <Button variant="outline" size="icon-sm" aria-label={`Previous ${view.toLowerCase()}`} onClick={() => setDay((current) => offsetCalendar(current, view, -1))}><ChevronLeftIcon /></Button>
            <Button variant="outline" size="sm" onClick={() => setDay(dateKey(new Date()))}>Today</Button>
            <Button variant="outline" size="icon-sm" aria-label={`Next ${view.toLowerCase()}`} onClick={() => setDay((current) => offsetCalendar(current, view, 1))}><ChevronRightIcon /></Button>
            <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
              <PopoverTrigger aria-label="Go to date" title="Go to date" render={<Button variant="outline" size="icon-sm" />}><CalendarDaysIcon /></PopoverTrigger>
              <PopoverContent align="start" aria-label="Go to date" className="w-auto gap-0 p-0">
                <Calendar mode="single" required selected={dateFromKey(day)} defaultMonth={dateFromKey(day)} weekStartsOn={firstDayOfWeek} autoFocus
                  onSelect={(date) => { setDay(dateKey(date)); setDatePickerOpen(false) }} />
              </PopoverContent>
            </Popover>
          </div>
          <h2 className="schedule-period" aria-live="polite">{period}</h2>
          <div className="view-switch schedule-views" role="group" aria-label="Calendar view">
            {views.map((option) => <Button key={option} size="sm" variant={view === option ? "default" : "ghost"} aria-pressed={view === option} onClick={() => setView(option)}>{option}</Button>)}
          </div>
        </div>
        <div className="schedule-layout">
          <section className="schedule-grid-panel" aria-label={`${view} grid`}>
            <CalendarGrid view={view} days={days} day={day} today={today} timeFormat={timeFormat} events={events} tasks={scheduledTasks} dayLabel={dayLabel} selectDay={setDay}
              renderEvent={renderEvent} renderTask={renderTask} dropTarget={dropTarget} onDragOver={dragOver} onDrop={drop} onDragLeave={dragLeave} onCreate={(date, initialStart) => setEditor({ day: date, initialStart })} />
          </section>
          <CalendarInspector day={day} label={dayLabel(day)} events={events.get(day) ?? []} tasks={scheduledTasks.get(day) ?? []} timeFormat={timeFormat} selectedId={selectedId}
            onOpen={open} onMove={setMoving} onRemove={(event) => {
              useTimeBlocksStore.getState().deleteOccurrence(event.block.id, event.scheduledDate)
              setMessage(`Removed ${event.block.title} on ${dayLabel(event.date)}.`)
            }} onComplete={onComplete} onAdd={onAdd} onNewEvent={() => setEditor({ day })} />
        </div>
        <p className="sr-only" role="status">{message}</p>
      </div>
      {editor && <CalendarEventEditor {...editor} onClose={() => setEditor(null)} onSave={(date) => { if (editor.block?.date !== date) setDay(date) }} />}
      {moving && <MoveEntry entry={moving} timeFormat={timeFormat} onMove={(date, start) => move(moving, date, start)} onClose={() => setMoving(null)} />}
    </div>
  )
}

function MoveEntry({ entry, timeFormat, onMove, onClose }: {
  entry: CalendarEntry; timeFormat: CalendarTimeFormat; onMove: (date: string, start?: number) => void; onClose: () => void
}) {
  const event = entry.kind === "event" ? entry.event : undefined
  const [date, setDate] = useState(entry.kind === "task" ? entry.task.due : entry.event.date)
  const [start, setStart] = useState(event?.start ?? 0)
  const timed = !!event && !event.block.allDay
  const title = entry.kind === "task" ? entry.task.title : entry.event.block.title

  function submit(action: FormEvent<HTMLFormElement>) {
    action.preventDefault()
    if (!date || (timed && !Number.isFinite(start))) return
    onMove(date, timed ? start : undefined)
    onClose()
  }

  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{entry.kind === "task" ? "Move deadline" : event?.block.repeat ? "Move this occurrence" : "Move event"}</DialogTitle><DialogDescription>{title}</DialogDescription></DialogHeader>
      <form className="grid gap-4" onSubmit={submit}>
        <label className="grid gap-1 text-sm font-medium">New date<Input type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={(action) => setDate(action.currentTarget.value)} required autoFocus /></label>
        {timed && <CalendarTimeField label="New start time" value={start} format={timeFormat} max={1440 - event.end + event.start} onChange={setStart} />}
        <DialogFooter><Button variant="outline" type="button" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!date || (timed && !Number.isFinite(start))}>Move</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
