import type { Project } from "../task-model"

export type Note = { id: string; project: Project; title: string; body: string; updated: string }

export type LibraryNote = Note & (
  | { kind: "standalone" }
  | { kind: "related" | "task"; taskId: string; taskTitle: string }
)

export function relatedNoteId(taskId: string) {
  return `related:${taskId}`
}
