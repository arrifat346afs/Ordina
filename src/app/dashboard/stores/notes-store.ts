import { create } from "zustand"
import type { Note } from "../notes/note-model"
import type { Project } from "../task-model"
import { initialWorkspace, saveWorkspace } from "./workspace-storage"

type NotesStore = {
  notes: Note[]
  addNote: (project: Project, content?: Pick<Note, "title" | "body">) => string
  updateNote: (id: string, patch: Partial<Pick<Note, "title" | "body" | "project">>) => void
  deleteNote: (id: string) => void
}

export const useNotesStore = create<NotesStore>((set) => ({
  notes: initialWorkspace.notes,
  addNote: (project, content) => {
    const id = crypto.randomUUID()
    const note = { id, project, title: content?.title ?? "", body: content?.body ?? "", updated: new Date().toISOString() }
    set(({ notes }) => ({ notes: [...notes, note] }))
    return id
  },
  updateNote: (id, patch) => {
    const updated = new Date().toISOString()
    set(({ notes }) => ({ notes: notes.map((note) => note.id === id ? { ...note, ...patch, updated } : note) }))
  },
  deleteNote: (id) => set(({ notes }) => ({ notes: notes.filter((note) => note.id !== id) })),
}))

useNotesStore.subscribe(({ notes }, previous) => {
  if (notes !== previous.notes) saveWorkspace({ notes })
})
