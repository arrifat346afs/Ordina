import { create } from "zustand"
import type { Task, TaskFields, WorkspacePage } from "../task-model"
import { useTasksStore } from "./tasks-store"
import { initialWorkspace } from "./workspace-storage"

export const dockedDetailsQuery = "(min-width: 1360px)"
export const dockedChatQuery = dockedDetailsQuery
type Overlay = { kind: "editor"; initial: TaskFields; task?: Task } | { kind: "delete"; id: string }
type SearchPage = "Notes" | "Bookmarks"
type WorkspaceNavigationStore = {
  page: WorkspacePage
  selectedId: string | null
  overlay: Overlay | null
  commandPaletteOpen: boolean
  chatOpen: boolean | null
  searchPage: SearchPage | null
  navigate: (page: WorkspacePage) => void
  selectTask: (selectedId: string | null) => void
  setOverlay: (overlay: Overlay | null) => void
  setCommandPaletteOpen: (open: boolean) => void
  setChatOpen: (open: boolean) => void
  openPageSearch: (page: SearchPage) => void
  clearPageSearch: () => void
}

export const useWorkspaceNavigationStore = create<WorkspaceNavigationStore>((set) => ({
  page: initialWorkspace.settings.startupPage,
  selectedId: initialWorkspace.settings.startupPage === "Tasks" && matchMedia(dockedDetailsQuery).matches && useTasksStore.getState().tasks.some((task) => task.id === "brief") ? "brief" : null,
  overlay: null,
  commandPaletteOpen: false,
  chatOpen: null,
  searchPage: null,
  navigate: (page) => set((current) => current.page === page ? current : { page, selectedId: null, searchPage: null }),
  selectTask: (selectedId) => set({ selectedId }),
  setOverlay: (overlay) => set({ overlay }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setChatOpen: (chatOpen) => set({ chatOpen }),
  openPageSearch: (page) => set((current) => current.page === page ? { searchPage: page } : { page, searchPage: page, selectedId: null }),
  clearPageSearch: () => set({ searchPage: null }),
}))
