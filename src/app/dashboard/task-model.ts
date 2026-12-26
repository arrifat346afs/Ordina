import { CalendarDaysIcon, CircleCheckIcon, InboxIcon, PlayIcon } from "lucide-react"

export const lanes = [
  { id: "inbox", label: "Inbox", description: "Capture and sort later", icon: InboxIcon },
  { id: "planned", label: "Planned", description: "Scheduled and ready", icon: CalendarDaysIcon },
  { id: "progress", label: "In progress", description: "Actively working on", icon: PlayIcon },
  { id: "done", label: "Done", description: "Completed tasks", icon: CircleCheckIcon },
] as const

export const projects = ["Personal", "Side Project", "Work", "Writing", "Travel", "Learning"] as const
export const priorities = ["Low", "Medium", "High"] as const
export const views = ["List", "Board", "Calendar"] as const

export type Status = (typeof lanes)[number]["id"]
export type Project = (typeof projects)[number]
export type Priority = (typeof priorities)[number]
export type TaskView = (typeof views)[number]
export type WorkspacePage = "Today" | "Notes" | "Tasks" | "Calendar" | "Bookmarks" | "Settings" | "Task Assistant"
export type ChecklistItem = { id: string; label: string; checked: boolean }
export type RelatedNote = { title: string; updated: string; body: string }
export type TaskFields = {
  title: string
  description: string
  status: Status
  project: Project
  priority: Priority
  due: string
}
export type Task = TaskFields & {
  id: string
  previousStatus?: Exclude<Status, "done">
  checklist: ChecklistItem[]
  notes: string
  relatedNote?: RelatedNote
  noteSource?: { id: string; item: string }
  bookmarked?: boolean
}

export function dateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export function dateFromKey(key: string) {
  return new Date(`${key}T00:00:00`)
}

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
const fullDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

export function formatDue(key: string, full = false) {
  return (full ? fullDate : shortDate).format(dateFromKey(key))
}
