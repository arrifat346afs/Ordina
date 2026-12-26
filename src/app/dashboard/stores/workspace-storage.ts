import { create } from "zustand"
import type { Note } from "../notes/note-model"
import { views, type Task, type TaskView } from "../task-model"
import { seedTasks } from "../task-seed"
import type { TimeBlock } from "../today/today-model"

const storageKey = "ordina.workspace.v1"
type SavedWorkspace = { tasks: Task[]; notes: Note[]; blocks: TimeBlock[]; defaultView: TaskView }
const defaults: SavedWorkspace = { tasks: seedTasks, notes: [], blocks: [], defaultView: "Board" }

function loadWorkspace(): SavedWorkspace {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return defaults
    const saved = JSON.parse(raw) as Partial<SavedWorkspace> | null
    return {
      tasks: Array.isArray(saved?.tasks) ? saved.tasks : defaults.tasks,
      notes: Array.isArray(saved?.notes) ? saved.notes : defaults.notes,
      blocks: Array.isArray(saved?.blocks) ? saved.blocks : defaults.blocks,
      defaultView: saved?.defaultView && views.includes(saved.defaultView) ? saved.defaultView : defaults.defaultView,
    }
  } catch {
    return defaults
  }
}

export const initialWorkspace = loadWorkspace()
export const useWorkspaceStorageError = create<boolean>(() => false)
let snapshot = initialWorkspace

export function saveWorkspace(patch: Partial<SavedWorkspace>) {
  snapshot = { ...snapshot, ...patch }
  try {
    localStorage.setItem(storageKey, JSON.stringify(snapshot))
    useWorkspaceStorageError.setState(false, true)
  } catch {
    useWorkspaceStorageError.setState(true, true)
  }
}
