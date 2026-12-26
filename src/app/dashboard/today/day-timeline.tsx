import { CalendarDaysIcon, PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatEventMinute, formatEventRange, type CalendarTimeFormat } from "../calendar/calendar-format"
import { occurrenceKey, type EventOccurrence } from "../calendar/calendar-model"
import { layoutBlocks, type TimeBlock } from "./today-model"
import "../calendar/calendar.css"

export function DayTimeline({ blocks, timeFormat, onAdd, onEdit }: {
  blocks: readonly EventOccurrence[]; timeFormat: CalendarTimeFormat; onAdd: () => void; onEdit: (block: TimeBlock) => void
}) {
  const timed = blocks.filter(({ block }) => !block.allDay)
  const allDay = blocks.filter(({ block }) => block.allDay)
  const start = Math.floor(Math.min(9 * 60, timed[0]?.start ?? Infinity) / 60)
  const end = Math.ceil(timed.reduce((latest, block) => Math.max(latest, block.end), 18 * 60) / 60)
  const rows = Array.from({ length: end - start + 1 }, (_, index) => start + index)
  const duration = (end - start) * 60

  return (
    <Card className="today-panel" aria-labelledby="today-timeline-title">
      <div className="today-panel-heading"><CalendarDaysIcon /><h2 id="today-timeline-title">Day timeline</h2><Button variant="outline" size="sm" onClick={onAdd}><PlusIcon />Time block</Button></div>
      {allDay.length > 0 && <div className="today-all-day">
        <span>All day</span>
        {allDay.map((event) => <button type="button" key={occurrenceKey(event)} className="schedule-entry" data-calendar-color={event.block.color ?? "neutral"} aria-label={`Edit ${event.block.title}, all day`} onClick={() => onEdit(event.block)}><span className="schedule-entry-dot" /><strong>{event.block.title}</strong></button>)}
      </div>}
      <div className="today-timeline" style={{ gridTemplateRows: `repeat(${rows.length - 1}, var(--timeline-hour)) 0` }}>
        {rows.map((hour) => <div className="today-timeline-hour" key={hour}><span>{formatEventMinute(hour * 60, timeFormat)}</span></div>)}
        <div className="today-timeline-track" style={{ gridRow: `1 / ${rows.length}` }}>
          {timed.length === 0 && <p className="today-timeline-empty">{allDay.length ? "No timed blocks scheduled." : "No time blocks scheduled."}</p>}
          {layoutBlocks(timed).map(({ block: event, column, columns }) => {
            const { block } = event
            const timing = formatEventRange(event, timeFormat)
            return <button
              key={occurrenceKey(event)}
              type="button"
              className="today-time-block"
              data-calendar-color={block.color ?? "neutral"}
              aria-label={`Edit ${block.title}, ${timing}`}
              title={`${block.title} · ${timing}`}
              style={{
                insetBlockStart: `${(event.start - start * 60) / duration * 100}%`,
                blockSize: `${(event.end - event.start) / duration * 100}%`,
                insetInlineStart: `${column / columns * 100}%`,
                inlineSize: `calc(${100 / columns}% - 3px)`,
              }}
              onClick={() => onEdit(block)}
            ><strong>{block.title}</strong><small>{timing}</small></button>
          })}
        </div>
      </div>
    </Card>
  )
}
