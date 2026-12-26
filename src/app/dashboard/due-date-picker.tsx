import { useState } from "react"
import { CalendarDaysIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { formatWorkspaceDate } from "./settings/settings-model"
import { useSettingsStore } from "./settings/settings-store"
import { dateFromKey, dateKey } from "./task-model"

export function DueDatePicker({ value, onChange, className }: { value: string; onChange: (value: string) => void; className?: string }) {
  const [open, setOpen] = useState(false)
  const firstDayOfWeek = useSettingsStore(({ settings }) => settings.firstDayOfWeek)
  const dateFormat = useSettingsStore(({ settings }) => settings.dateFormat)
  const selected = value ? dateFromKey(value) : undefined
  const display = selected ? formatWorkspaceDate(selected, dateFormat) : "Pick a date"

  function select(date: Date | undefined) {
    onChange(date ? dateKey(date) : "")
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={className} aria-label={`Due date: ${display}`} render={<Button type="button" variant="outline" className="justify-start" />}>
        <CalendarDaysIcon />{display}
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Choose a due date" className="w-auto gap-0 p-0">
        <Calendar mode="single" selected={selected} defaultMonth={selected} onSelect={select} weekStartsOn={firstDayOfWeek} autoFocus />
        {selected && <Button type="button" variant="ghost" className="mx-3 mb-3" onClick={() => select(undefined)}>Clear date</Button>}
      </PopoverContent>
    </Popover>
  )
}
