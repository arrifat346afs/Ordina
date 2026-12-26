import { CalendarDaysIcon, ChevronDownIcon, FileTextIcon, PlusIcon, SquareCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

export function TodayNewMenu({ onTask, onNote, onBlock }: { onTask: () => void; onNote: () => void; onBlock: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="New" render={<Button />}><PlusIcon />New<ChevronDownIcon /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onTask}><SquareCheckIcon />New task</DropdownMenuItem>
        <DropdownMenuItem onClick={onNote}><FileTextIcon />New note</DropdownMenuItem>
        <DropdownMenuItem onClick={onBlock}><CalendarDaysIcon />New time block</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
