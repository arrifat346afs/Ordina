import { formatWorkspaceTime } from "../settings/settings-model"
import { eventDateTime, type EventOccurrence } from "./calendar-model"

export type CalendarTimeFormat = Parameters<typeof formatWorkspaceTime>[1]

export function formatEventMinute(minute: number, format: CalendarTimeFormat) {
  if (minute === 1440 && format === "24h") return "24:00"
  return formatWorkspaceTime(eventDateTime("2000-01-15", minute), format)
}

export function formatEventRange(event: EventOccurrence, format: CalendarTimeFormat) {
  return event.block.allDay ? "All day" : `${formatEventMinute(event.start, format)}–${formatEventMinute(event.end, format)}`
}
