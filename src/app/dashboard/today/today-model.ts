import { dateFromKey, dateKey, type Project } from "../task-model"

export type EventRepeat = "daily" | "weekly" | "monthly" | "yearly"
export type EventColor = "neutral" | "focus" | "personal" | "planning" | "important"
export type EventSlot = { date: string; start: number; end: number }
export type TimeBlock = EventSlot & {
  id: string
  title: string
  allDay?: boolean
  repeat?: EventRepeat
  reminder?: number
  color?: EventColor
  project?: Project
  exceptions?: Record<string, EventSlot | null>
}

export function offsetDay(day: string, offset: number) {
  const date = dateFromKey(day)
  date.setDate(date.getDate() + offset)
  return dateKey(date)
}

export function weekDays(day: string, firstDayOfWeek: number) {
  const start = (dateFromKey(day).getDay() - firstDayOfWeek + 7) % 7
  return Array.from({ length: 7 }, (_, i) => offsetDay(day, i - start))
}

export function layoutBlocks<T extends Pick<EventSlot, "start" | "end">>(blocks: readonly T[]) {
  const positions: { block: T; column: number; columns: number }[] = []
  const ends: number[] = []
  let groupStart = 0
  let groupEnd = 0

  function finishGroup() {
    for (let i = groupStart; i < positions.length; i++) positions[i].columns = ends.length
    groupStart = positions.length
    ends.length = 0
  }

  for (const block of blocks) {
    if (block.start >= groupEnd) finishGroup()
    groupEnd = Math.max(groupEnd, block.end)
    let column = ends.findIndex((end) => end <= block.start)
    if (column < 0) column = ends.length
    ends[column] = block.end
    positions.push({ block, column, columns: 1 })
  }
  finishGroup()
  return positions
}
