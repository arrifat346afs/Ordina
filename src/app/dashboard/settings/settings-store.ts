import { create } from "zustand"
import { initialWorkspace, saveWorkspace } from "../stores/workspace-storage"
import { normalizeWorkspaceSettings, type WorkspaceSettings } from "./settings-model"

type SettingsStore = {
  settings: WorkspaceSettings
  updateSettings: (patch: Partial<WorkspaceSettings>) => void
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: normalizeWorkspaceSettings(initialWorkspace.settings),
  updateSettings: (patch) => set(({ settings }) => ({ settings: { ...settings, ...patch } })),
}))

useSettingsStore.subscribe(({ settings }, previous) => {
  if (settings !== previous.settings) saveWorkspace({ settings })
})
