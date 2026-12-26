import { useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSettingsStore } from "./settings/settings-store"
import { dateFromKey, dateKey, type Task } from "./task-model"
import { weekDays } from "./today/today-model"

const monthName = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: "short" })

export function TaskCalendar({ tasks, initialDate, selectedId, onSelect, onAdd }: {
  tasks: readonly Task[]
  initialDate: string
  selectedId: string | null
  onSelect: (id: string) => void
  onAdd: (day: string) => void
}) {
  const [month, setMonth] = useState(() => dateFromKey(initialDate))
  const firstDayOfWeek = useSettingsStore((state) => state.settings.firstDayOfWeek)
  const year = month.getFullYear()
  const index = month.getMonth()
  const today = dateKey(new Date())
  const daysInMonth = new Date(year, index + 1, 0).getDate()
  const offset = (new Date(year, index, 1).getDay() - firstDayOfWeek + 7) % 7
  const cells = Math.ceil((daysInMonth + offset) / 7) * 7
  const byDate = new Map<string, Task[]>()
  const monthKey = dateKey(new Date(year, index, 1)).slice(0, 7)
  for (const task of tasks) {
    if (task.due.slice(0, 7) !== monthKey) continue
    const group = byDate.get(task.due)
    if (group) group.push(task)
    else byDate.set(task.due, [task])
  }

  return (
    <section className="task-calendar" aria-label="Task calendar">
      <header>
        <h2 aria-live="polite">{monthName.format(month)}</h2>
        <Button variant="outline" size="sm" onClick={() => setMonth(new Date())}>Today</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => setMonth(new Date(year, index - 1, 1))}><ChevronLeftIcon /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => setMonth(new Date(year, index + 1, 1))}><ChevronRightIcon /></Button>
      </header>
      <div className="calendar-scroll" tabIndex={0} role="region" aria-label="Calendar days">
        <div className="calendar-grid">
          {weekDays(today, firstDayOfWeek).map((day) => <div className="calendar-weekday" key={day}>{weekdayName.format(dateFromKey(day))}</div>)}
          {Array.from({ length: cells }, (_, cell) => {
            const day = cell - offset + 1
            if (day < 1 || day > daysInMonth) return <div key={cell} className="calendar-cell calendar-outside" aria-hidden="true" />
            const key = dateKey(new Date(year, index, day))
            return <div key={cell} className="calendar-cell" data-today={key === today}>
              <button type="button" className="calendar-day" aria-label={`Add task on ${monthName.format(month)} day ${day}`} aria-current={key === today ? "date" : undefined} onClick={() => onAdd(key)}>{day}</button>
              {byDate.get(key)?.map((task) => <button type="button" className="calendar-task" data-done={task.status === "done"} aria-pressed={task.id === selectedId} key={task.id} onClick={() => onSelect(task.id)}><span>{task.title}</span></button>)}
            </div>
          })}
        </div>
      </div>
    </section>
  )
}
