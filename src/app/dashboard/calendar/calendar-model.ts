import { addMonths, differenceInCalendarDays, startOfMonth, endOfMonth } from "date-fns"
import { dateFromKey, dateKey } from "../task-model"
import { offsetDay, weekDays, type EventSlot, type TimeBlock } from "../today/today-model"

export type CalendarView = "Month" | "Week" | "Day"
export type EventOccurrence = EventSlot & { block: TimeBlock; scheduledDate: string }

export function visibleDays(day: string, view: CalendarView, firstDayOfWeek: number) {
  if (view === "Day") return [day]
  if (view === "Week") return weekDays(day, firstDayOfWeek)
  const month = dateFromKey(day)
  const start = weekDays(dateKey(startOfMonth(month)), firstDayOfWeek)[0]
  const end = weekDays(dateKey(endOfMonth(month)), firstDayOfWeek)[6]
  return Array.from({ length: differenceInCalendarDays(dateFromKey(end), dateFromKey(start)) + 1 }, (_, i) => offsetDay(start, i))
}

export function offsetCalendar(day: string, view: CalendarView, direction: -1 | 1) {
  if (view === "Month") return dateKey(addMonths(dateFromKey(day), direction))
  return offsetDay(day, direction * (view === "Week" ? 7 : 1))
}

function repeatsOn(block: TimeBlock, day: string, date: Date) {
  if (day === block.date) return true
  if (!block.repeat || day < block.date) return false
  if (block.repeat === "daily") return true
  const anchor = dateFromKey(block.date)
  if (block.repeat === "weekly") return date.getDay() === anchor.getDay()
  if (block.repeat === "yearly" && date.getMonth() !== anchor.getMonth()) return false
  return date.getDate() === Math.min(anchor.getDate(), endOfMonth(date).getDate())
}

export function occurrenceKey({ block, scheduledDate }: EventOccurrence) {
  return `${block.id}/${scheduledDate}`
}

export function calendarOccurrences(blocks: readonly TimeBlock[], days: readonly string[]) {
  const dates = days.map((day) => ({ day, date: dateFromKey(day) }))
  const occurrences = new Map<string, EventOccurrence[]>(days.map((day) => [day, []]))
  for (const block of blocks) {
    if (!block.repeat) {
      occurrences.get(block.date)?.push({ block, scheduledDate: block.date, date: block.date, start: block.start, end: block.end })
      continue
    }
    for (const { day, date } of dates) {
      if (block.exceptions?.[day] !== undefined || !repeatsOn(block, day, date)) continue
      occurrences.get(day)?.push({ block, scheduledDate: day, date: day, start: block.start, end: block.end })
    }
    for (const [scheduledDate, slot] of Object.entries(block.exceptions ?? {})) {
      if (slot) occurrences.get(slot.date)?.push({ ...slot, block, scheduledDate })
    }
  }
  for (const items of occurrences.values()) {
    items.sort((a, b) => Number(!!b.block.allDay) - Number(!!a.block.allDay) || a.start - b.start || a.end - b.end || a.block.title.localeCompare(b.block.title))
  }
  return occurrences
}

export function rescheduleBlock(block: TimeBlock, scheduledDate: string, date: string, requestedStart?: number): TimeBlock {
  if (!repeatsOn(block, scheduledDate, dateFromKey(scheduledDate))) return block
  const exception = block.repeat ? block.exceptions?.[scheduledDate] : undefined
  if (exception === null) return block
  const current = exception ?? { date: scheduledDate, start: block.start, end: block.end }
  const duration = current.end - current.start
  const start = block.allDay || requestedStart === undefined ? current.start : Math.max(0, Math.min(requestedStart, 1440 - duration))
  if (current.date === date && current.start === start) return block
  const slot = { date, start, end: start + duration }
  if (!block.repeat) return { ...block, ...slot }
  const exceptions = { ...block.exceptions }
  if (scheduledDate === date && block.start === start && block.end === slot.end) delete exceptions[scheduledDate]
  else exceptions[scheduledDate] = slot
  return { ...block, exceptions }
}

export function removeOccurrence(block: TimeBlock, scheduledDate: string): TimeBlock {
  return { ...block, exceptions: { ...block.exceptions, [scheduledDate]: null } }
}

export function eventDateTime(day: string, minutes: number) {
  const date = dateFromKey(day)
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return date
}
