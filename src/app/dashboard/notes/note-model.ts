import { formatWorkspaceDate, formatWorkspaceTime, type WorkspaceSettings } from "../settings/settings-model"
import { dateFromKey, type Project, type Task } from "../task-model"

const noteDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

export type Note = { id: string; project: Project; title: string; body: string; updated: string }
export type NoteDraft = { title?: string; body?: string }

export type LibraryNote = Note & (
  | { kind: "standalone" }
  | { kind: "related" | "task"; taskId: string; taskTitle: string }
)

export function relatedNoteId(taskId: string) {
  return `related:${taskId}`
}

export function formatNoteUpdated(updated: string, dateFormat: WorkspaceSettings["dateFormat"], timeFormat: WorkspaceSettings["timeFormat"]) {
  if (!updated.includes("T")) return formatWorkspaceDate(dateFromKey(updated), dateFormat)
  const date = new Date(updated)
  return dateFormat === "system" && timeFormat === "system" ? noteDateTime.format(date)
    : `${formatWorkspaceDate(date, dateFormat)} · ${formatWorkspaceTime(date, timeFormat)}`
}

export function buildNoteLibrary(notes: readonly Note[], tasks: readonly Task[], tabs: readonly string[] = []) {
  const library: LibraryNote[] = notes.map((note) => ({ ...note, kind: "standalone" }))
  for (const { id, title, project, relatedNote, notes: body } of tasks) {
    const source = { taskId: id, taskTitle: title, project }
    if (relatedNote) library.push({ ...relatedNote, ...source, id: relatedNoteId(id), kind: "related" })
    const taskNoteId = `task:${id}`
    if (body.trim() || tabs.includes(taskNoteId)) library.push({ ...source, id: taskNoteId, title, body, updated: "", kind: "task" })
  }
  return library.sort((a, b) => b.updated.localeCompare(a.updated))
}
