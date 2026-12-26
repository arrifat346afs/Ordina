import { create } from "zustand"

type NoteTabsStore = {
  tabs: string[]
  activeId: string | null | undefined
  openNote: (id: string) => void
  closeNote: (id: string) => void
  retainNotes: (available: ReadonlySet<string>) => void
}

export const useNoteTabsStore = create<NoteTabsStore>((set) => ({
  tabs: [],
  activeId: undefined,
  openNote: (id) => set(({ tabs }) => ({ tabs: tabs.includes(id) ? tabs : [...tabs, id], activeId: id })),
  closeNote: (id) => set((state) => {
    const index = state.tabs.indexOf(id)
    if (index < 0) return state
    const tabs = state.tabs.filter((tab) => tab !== id)
    return { tabs, activeId: state.activeId === id ? tabs[Math.min(index, tabs.length - 1)] ?? null : state.activeId }
  }),
  retainNotes: (available) => set((state) => {
    const tabs = state.tabs.filter((id) => available.has(id))
    if (tabs.length === state.tabs.length) return state
    return { tabs, activeId: state.activeId && !available.has(state.activeId) ? tabs[tabs.length - 1] ?? null : state.activeId }
  }),
}))
