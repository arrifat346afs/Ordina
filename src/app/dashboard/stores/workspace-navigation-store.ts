import { create } from "zustand"
import type { Task, TaskFields, WorkspacePage } from "../task-model"
import { useTasksStore } from "./tasks-store"
import { initialWorkspace } from "./workspace-storage"

export const dockedDetailsQuery = "(min-width: 1360px)"
type Overlay = { kind: "editor"; initial: TaskFields; task?: Task } | { kind: "delete"; id: string }
type WorkspaceNavigationStore = {
  page: WorkspacePage
  selectedId: string | null
  overlay: Overlay | null
  navigate: (page: WorkspacePage) => void
  selectTask: (selectedId: string | null) => void
  setOverlay: (overlay: Overlay | null) => void
}

export const useWorkspaceNavigationStore = create<WorkspaceNavigationStore>((set) => ({
  page: initialWorkspace.settings.startupPage,
  selectedId: initialWorkspace.settings.startupPage === "Tasks" && matchMedia(dockedDetailsQuery).matches && useTasksStore.getState().tasks.some((task) => task.id === "brief") ? "brief" : null,
  overlay: null,
  navigate: (page) => set((current) => current.page === page ? current : { page, selectedId: null }),
  selectTask: (selectedId) => set({ selectedId }),
  setOverlay: (overlay) => set({ overlay }),
}))
