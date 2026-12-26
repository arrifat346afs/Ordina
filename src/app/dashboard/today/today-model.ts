import { dateFromKey, dateKey } from "../task-model"

export type TimeBlock = { id: string; date: string; title: string; start: number; end: number }

export function offsetDay(day: string, offset: number) {
  const date = dateFromKey(day)
  date.setDate(date.getDate() + offset)
  return dateKey(date)
}

export function weekDays(day: string) {
  const monday = (dateFromKey(day).getDay() + 6) % 7
  return Array.from({ length: 7 }, (_, i) => offsetDay(day, i - monday))
}

export function formatTime(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
}

export function layoutBlocks(blocks: readonly TimeBlock[]) {
  const positions: { block: TimeBlock; column: number; columns: number }[] = []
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
