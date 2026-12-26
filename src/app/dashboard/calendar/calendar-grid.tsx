import { useLayoutEffect, useRef, type CSSProperties, type DragEvent, type DragEventHandler, type MouseEvent, type ReactNode } from "react"
import { dateFromKey, type Task } from "../task-model"
import { layoutBlocks } from "../today/today-model"
import { formatEventMinute, type CalendarTimeFormat } from "./calendar-format"
import type { CalendarView, EventOccurrence } from "./calendar-model"

export type DropTarget = { date: string; start?: number }

type CalendarGridProps = {
  view: CalendarView; days: readonly string[]; day: string; today: string; timeFormat: CalendarTimeFormat
  events: ReadonlyMap<string, readonly EventOccurrence[]>; tasks: ReadonlyMap<string, readonly Task[]>
  dayLabel: (date: string) => string; selectDay: (date: string) => void; onCreate: (date: string, start: number) => void
  renderEvent: (event: EventOccurrence, style?: CSSProperties) => ReactNode; renderTask: (task: Task) => ReactNode
  dropTarget: DropTarget | null
  onDragOver: (event: DragEvent<HTMLElement>, date: string, start?: number) => void
  onDrop: (event: DragEvent<HTMLElement>, date: string, start?: number) => void
  onDragLeave: DragEventHandler<HTMLElement>
}

const weekdays = new Intl.DateTimeFormat(undefined, { weekday: "short" })
const dayNumbers = new Intl.DateTimeFormat(undefined, { day: "numeric" })
const hours = Array.from({ length: 24 }, (_, index) => index)
const maxVisible = 3

function DayButton({ date, day, today, dayLabel, selectDay, showWeekday = false }: Pick<CalendarGridProps, "day" | "today" | "dayLabel" | "selectDay"> & { date: string; showWeekday?: boolean }) {
  const parsed = dateFromKey(date)
  return <button type="button" className="schedule-date" aria-current={date === today ? "date" : undefined} aria-pressed={date === day} aria-label={dayLabel(date)} onClick={() => selectDay(date)}>
    {showWeekday && <span>{weekdays.format(parsed)}</span>}<strong>{dayNumbers.format(parsed)}</strong>
  </button>
}

function MonthGrid(props: CalendarGridProps) {
  const { days, day, events, tasks, dayLabel, selectDay, renderEvent, renderTask, dropTarget, onDragOver, onDrop, onDragLeave } = props
  const month = day.slice(0, 7)
  return <div className="schedule-month" aria-label="Month calendar">
    {days.slice(0, 7).map((date) => <div className="schedule-weekday" key={date}>{weekdays.format(dateFromKey(date))}</div>)}
    {days.map((date) => {
      const dayEvents = events.get(date) ?? []
      const dayTasks = tasks.get(date) ?? []
      const visibleTasks = Math.max(0, maxVisible - dayEvents.length)
      const hidden = dayEvents.length + dayTasks.length - maxVisible
      return <div className="schedule-cell" key={date} data-outside={date.slice(0, 7) !== month} data-selected={date === day} data-drop={dropTarget?.date === date}
        onDragOver={(event) => onDragOver(event, date)} onDrop={(event) => onDrop(event, date)} onDragLeave={onDragLeave}>
        <DayButton {...props} date={date} />
        <div className="schedule-cell-entries">
          {dayEvents.slice(0, maxVisible).map((event) => renderEvent(event))}
          {dayTasks.slice(0, visibleTasks).map(renderTask)}
          {hidden > 0 && <button type="button" className="schedule-more" aria-label={`Show ${hidden} more on ${dayLabel(date)}`} onClick={() => selectDay(date)}>+{hidden}<span> more</span></button>}
        </div>
      </div>
    })}
  </div>
}

function minuteAtPointer(event: MouseEvent<HTMLElement>) {
  const bounds = event.currentTarget.getBoundingClientRect()
  const proportion = (event.clientY - bounds.top) / bounds.height
  return Math.min(1425, Math.max(0, Math.floor(proportion * 96) * 15))
}

function TimedGrid(props: CalendarGridProps) {
  const { days, day, view, events, tasks, timeFormat, renderEvent, renderTask, dropTarget, onDragOver, onDrop, onDragLeave, onCreate } = props
  const scroll = useRef<HTMLDivElement>(null)
  const anchorHour = useRef<HTMLDivElement>(null)
  let earliestHour = 8
  for (const items of events.values()) {
    const firstTimed = items.find((event) => !event.block.allDay)
    if (firstTimed) earliestHour = Math.min(earliestHour, Math.floor(firstTimed.start / 60))
  }

  useLayoutEffect(() => {
    const region = scroll.current
    const hour = anchorHour.current
    if (region && hour) region.scrollTop = hour.offsetTop
  }, [view])

  return <div ref={scroll} className="schedule-timeline-scroll" tabIndex={0} role="region" aria-label={`${view} calendar, scroll for more hours`} data-view={view}>
    <div className="schedule-timeline-inner">
      <div className="schedule-timeline-header">
        <div className="schedule-day-label">All day</div>
        {days.map((date) => <div className="schedule-all-day" key={date} data-selected={date === day} data-drop={dropTarget?.date === date && dropTarget.start === undefined}
          onDragOver={(event) => onDragOver(event, date)} onDrop={(event) => onDrop(event, date)} onDragLeave={onDragLeave}>
          <DayButton {...props} date={date} showWeekday />
          {events.get(date)?.filter((event) => event.block.allDay).map((event) => renderEvent(event))}
          {tasks.get(date)?.map(renderTask)}
        </div>)}
      </div>
      <div className="schedule-timeline-body">
        <div className="schedule-hours" aria-hidden="true">{hours.map((hour) => <div key={hour} ref={hour === earliestHour ? anchorHour : undefined}>{formatEventMinute(hour * 60, timeFormat)}</div>)}</div>
        {days.map((date) => {
          const timedEvents = events.get(date)?.filter((event) => !event.block.allDay) ?? []
          const slot = dropTarget?.date === date ? dropTarget.start : undefined
          return <div className="schedule-lane" key={date} data-selected={date === day} data-drop={dropTarget?.date === date && slot === undefined}
            onDragOver={(event) => onDragOver(event, date, minuteAtPointer(event))} onDrop={(event) => onDrop(event, date, minuteAtPointer(event))} onDragLeave={onDragLeave}
            onDoubleClick={(event) => { if (event.target === event.currentTarget) onCreate(date, minuteAtPointer(event)) }}>
            {slot !== undefined && <span aria-hidden="true" className="schedule-drop-slot" style={{ top: `${slot / 14.4}%` }} />}
            {layoutBlocks(timedEvents).map(({ block, column, columns }) => renderEvent(block, {
              insetBlockStart: `${block.start / 14.4}%`, blockSize: `${(block.end - block.start) / 14.4}%`,
              insetInlineStart: `calc(${column / columns * 100}% + 2px)`, inlineSize: `calc(${100 / columns}% - 4px)`,
            }))}
          </div>
        })}
      </div>
    </div>
  </div>
}

export function CalendarGrid(props: CalendarGridProps) {
  return props.view === "Month" ? <MonthGrid {...props} /> : <TimedGrid {...props} />
}
