import { create } from "zustand"
import { views, type Task, type TaskView } from "../task-model"
import { seedTasks } from "../task-seed"

// Keep the existing on-disk format while tasks and preferences have separate owners.
const storageKey = "ordina.workspace.v1"
type SavedWorkspace = { tasks: Task[]; defaultView: TaskView }
const defaults: SavedWorkspace = { tasks: seedTasks, defaultView: "Board" }

function loadWorkspace(): SavedWorkspace {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return defaults
    const saved = JSON.parse(raw) as Partial<SavedWorkspace> | null
    return {
      tasks: Array.isArray(saved?.tasks) ? saved.tasks : defaults.tasks,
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
