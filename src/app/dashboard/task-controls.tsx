import type { ReactNode } from "react"
import { CalendarDaysIcon, ChevronDownIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { formatWorkspaceDate } from "./settings/settings-model"
import { useSettingsStore } from "./settings/settings-store"
import { dateFromKey, type ChecklistItem, type Project } from "./task-model"

const shortDate = { month: "short", day: "numeric" } as const

export function ChoiceMenu<T extends string>({ label, value, options, onChange, children, className = "" }: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  children?: ReactNode
  className?: string
}) {
  const current = options.find((option) => option.value === value)?.label
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`${label}: ${current}`} render={<Button variant="outline" size="sm" className={`task-control ${className}`} />}>
        {children}{current}<ChevronDownIcon className="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => {
          const choice = options.find((option) => option.value === next)
          if (choice) onChange(choice.value)
        }}>
          {options.map((option) => <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>{option.label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ProjectBadge({ project }: { project: Project }) {
  return <span className="task-chip">{project}</span>
}

export function DueBadge({ due }: { due: string }) {
  const dateFormat = useSettingsStore(({ settings }) => settings.dateFormat)
  return <time className="task-chip task-chip-date" dateTime={due}><CalendarDaysIcon />{formatWorkspaceDate(dateFromKey(due), dateFormat, shortDate)}</time>
}

export function TaskCheck({ checked, label, onChange }: { checked: boolean; label: string; onChange: () => void }) {
  return <Checkbox className="task-check" checked={checked} aria-label={label} onCheckedChange={onChange} />
}

export function ChecklistRows({ items, onToggle }: { items: readonly ChecklistItem[]; onToggle: (id: string) => void }) {
  return <ul className="checklist-rows">
    {items.map((item) => (
      <li key={item.id}>
        <label data-checked={item.checked}>
          <TaskCheck label={item.label} checked={item.checked} onChange={() => onToggle(item.id)} />
          <span>{item.label}</span>
        </label>
      </li>
    ))}
  </ul>
}
