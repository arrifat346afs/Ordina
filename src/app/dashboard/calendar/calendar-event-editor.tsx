import { isTauri } from "@tauri-apps/api/core"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatWorkspaceDate } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useTimeBlocksStore } from "../stores/time-blocks-store"
import { dateFromKey, projects, type Project } from "../task-model"
import type { EventColor, EventRepeat, TimeBlock } from "../today/today-model"
import { formatEventMinute, type CalendarTimeFormat } from "./calendar-format"
import { allDayReminderMinute, reminderOptions, requestCalendarReminderPermission } from "./calendar-reminders"

export const eventColors: readonly { value: EventColor; label: string }[] = [
  { value: "neutral", label: "Neutral" },
  { value: "focus", label: "Focus" },
  { value: "personal", label: "Personal" },
  { value: "planning", label: "Planning" },
  { value: "important", label: "Important" },
]

type Choice<T> = { value: T; label: string }
const repeats: readonly Choice<EventRepeat | "none">[] = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
]
const reminders = [{ value: -1, label: "No reminder" }, ...reminderOptions]
const projectChoices: readonly Choice<Project | "none">[] = [{ value: "none", label: "No project" }, ...projects.map((value) => ({ value, label: value }))]

function CalendarChoice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly Choice<T>[]; onChange: (value: T) => void
}) {
  return <div className="grid min-w-0 gap-1">
    <span className="text-sm font-medium">{label}</span>
    <Select items={options} value={value} onValueChange={(next) => { if (next !== null) onChange(next) }}>
      <SelectTrigger className="w-full min-w-0" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select>
  </div>
}

function timeInputValue(minutes: number) {
  const hour = String(Math.floor(minutes / 60)).padStart(2, "0")
  const minute = String(minutes % 60).padStart(2, "0")
  return `${hour}:${minute}`
}

export function CalendarTimeField({ label, value, format, min = 0, max = 1439, onChange }: {
  label: string; value: number; format: CalendarTimeFormat; min?: number; max?: number; onChange: (value: number) => void
}) {
  const endOfDay = value === 1440
  return <div className="grid min-w-0 gap-1">
    <label className="grid gap-1 text-sm font-medium">{label}
      {endOfDay ? <span className="text-muted-foreground">End of day</span> : <Input type="time" className="min-w-0" required
        title={Number.isFinite(value) ? formatEventMinute(value, format) : undefined}
        min={timeInputValue(min)} max={timeInputValue(Math.min(max, 1439))}
        value={Number.isFinite(value) ? timeInputValue(value) : ""}
        onChange={(event) => {
          const [hour, minute] = event.currentTarget.value.split(":").map(Number)
          onChange(hour * 60 + minute)
        }} />}
    </label>
    {max === 1440 && <label className="flex items-center gap-2 text-xs"><Checkbox checked={endOfDay} onCheckedChange={(checked) => onChange(checked ? 1440 : 1439)} />End of day</label>}
  </div>
}

export function CalendarEventEditor({ day, block, initialStart, kind = "event", onClose, onSave }: {
  day: string; block?: TimeBlock; initialStart?: number; kind?: "event" | "time block"; onClose: () => void; onSave?: (day: string) => void
}) {
  const { dateFormat, timeFormat, notifications } = useSettingsStore((state) => state.settings)
  const [title, setTitle] = useState(block?.title ?? "")
  const [date, setDate] = useState(block?.date ?? day)
  const [allDay, setAllDay] = useState(block?.allDay ?? false)
  const [start, setStart] = useState(block && !block.allDay ? block.start : initialStart ?? 9 * 60)
  const [end, setEnd] = useState(block && !block.allDay ? block.end : Math.min((initialStart ?? 9 * 60) + 60, 1440))
  const [repeat, setRepeat] = useState<EventRepeat | "none">(block?.repeat ?? "none")
  const [reminder, setReminder] = useState(block?.reminder ?? -1)
  const [color, setColor] = useState<EventColor>(block?.color ?? "neutral")
  const [project, setProject] = useState<Project | "none">(block?.project ?? "none")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const validRange = allDay || end > start
  const repeatRuleChanged = !!block && (block.date !== date || (block.repeat ?? "none") !== repeat || !!block.allDay !== allDay)
  const hasExceptions = !!block?.exceptions && Object.keys(block.exceptions).length > 0
  const saving = !!title.trim() && !!date && validRange

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!saving) return
    useTimeBlocksStore.getState().saveBlock({
      id: block?.id ?? crypto.randomUUID(), title: title.trim(), date,
      start: allDay ? 0 : start, end: allDay ? 1440 : end, allDay,
      repeat: repeat === "none" ? undefined : repeat,
      reminder: reminder < 0 ? undefined : reminder,
      color, project: project === "none" ? undefined : project,
      exceptions: repeatRuleChanged ? undefined : block?.exceptions,
    })
    if (notifications && reminder >= 0 && typeof Notification !== "undefined" && Notification.permission === "default") {
      void requestCalendarReminderPermission()
    }
    onSave?.(date)
    onClose()
  }

  if (block && confirmDelete) return <Dialog open onOpenChange={(open) => { if (!open) setConfirmDelete(false) }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{block.repeat ? "Delete recurring series?" : `Delete ${kind}?`}</DialogTitle>
        <DialogDescription>{block.repeat ? `All occurrences of “${block.title}” will be removed.` : `“${block.title}” will be removed from your calendar.`}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="outline" autoFocus onClick={() => setConfirmDelete(false)}>Cancel</Button>
        <Button type="button" variant="destructive" onClick={() => { useTimeBlocksStore.getState().deleteBlock(block.id); onClose() }}>Delete</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{block?.repeat ? "Edit recurring series" : `${block ? "Edit" : "New"} ${kind}`}</DialogTitle>
          <DialogDescription>{block?.repeat ? "Changes apply to the series. Use Move on a calendar entry to reschedule just that occurrence." : formatWorkspaceDate(dateFromKey(day), dateFormat, { dateStyle: "full" })}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="grid gap-1 text-sm font-medium">Title<Input value={title} onChange={(event) => setTitle(event.currentTarget.value)} required autoFocus /></label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
            <label className="grid gap-1 text-sm font-medium">{repeat === "none" ? "Date" : "First date"}<Input type="date" className="block min-w-0" min="0001-01-01" max="9999-12-31" value={date} onChange={(event) => setDate(event.currentTarget.value)} required /></label>
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium"><Checkbox checked={allDay} onCheckedChange={setAllDay} />All day</label>
          </div>
          {!allDay && <div className="grid grid-cols-2 gap-3">
            <CalendarTimeField label="Start" value={start} format={timeFormat} onChange={setStart} />
            <CalendarTimeField label="End" value={end} format={timeFormat} min={1} max={1440} onChange={setEnd} />
          </div>}
          {!validRange && <p role="status" className="text-sm text-destructive">End time must be after start time.</p>}
          <div className="grid grid-cols-2 gap-3">
            <CalendarChoice label="Repeat" value={repeat} options={repeats} onChange={setRepeat} />
            <CalendarChoice label="Reminder" value={reminder} options={reminders} onChange={setReminder} />
            <CalendarChoice label="Color" value={color} options={eventColors} onChange={setColor} />
            <CalendarChoice label="Project" value={project} options={projectChoices} onChange={setProject} />
          </div>
          {reminder >= 0 && <p className="text-xs text-warning-foreground">{notifications
            ? `${isTauri() ? "Reminders continue when the window is closed to the system tray." : "Keep this tab open to receive reminders."}${allDay ? ` All-day reminders use ${formatEventMinute(allDayReminderMinute, timeFormat)} as the start.` : ""}`
            : "Enable notifications in Settings to receive reminders."}</p>}
          {repeatRuleChanged && hasExceptions && <p role="status" className="text-xs text-muted-foreground">Changing the first date, repeat schedule, or all-day status resets individual moves and removals.</p>}
          <DialogFooter className="mt-1">
            {block && <Button type="button" variant="destructive" onClick={() => setConfirmDelete(true)}>{block.repeat ? "Delete series" : `Delete ${kind}`}</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!saving}>{kind === "time block" ? "Save block" : "Save event"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
