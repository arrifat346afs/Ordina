import { formatDue, type Project, type Task } from "../task-model"

const noteDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

export type Note = { id: string; project: Project; title: string; body: string; updated: string }

export type LibraryNote = Note & (
  | { kind: "standalone" }
  | { kind: "related" | "task"; taskId: string; taskTitle: string }
)

export function relatedNoteId(taskId: string) {
  return `related:${taskId}`
}

export function formatNoteUpdated(updated: string) {
  return updated.includes("T") ? noteDateTime.format(new Date(updated)) : formatDue(updated, true)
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
