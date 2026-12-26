import { create } from "zustand"
import type { Priority, Project, Status, TaskView } from "../task-model"
import { useWorkspacePreferencesStore } from "./workspace-preferences-store"

type TaskFilters = { project: Project | "all"; priority: Priority | "all"; status: Status | "all" }
type TaskBrowsingStore = {
  view: TaskView
  filters: TaskFilters
  query: string
  searchOpen: boolean
  setView: (view: TaskView) => void
  updateFilters: (patch: Partial<TaskFilters>) => void
  setQuery: (query: string) => void
  setSearchOpen: (searchOpen: boolean) => void
}

export const useTaskBrowsingStore = create<TaskBrowsingStore>((set) => ({
  view: useWorkspacePreferencesStore.getState().defaultView,
  filters: { project: "all", priority: "all", status: "all" },
  query: "",
  searchOpen: false,
  setView: (view) => set({ view }),
  updateFilters: (patch) => set(({ filters }) => ({ filters: { ...filters, ...patch } })),
  setQuery: (query) => set({ query }),
  setSearchOpen: (searchOpen) => set(searchOpen ? { searchOpen } : { searchOpen, query: "" }),
}))
