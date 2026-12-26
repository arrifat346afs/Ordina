import { create } from "zustand"
import { initialWorkspace, saveWorkspace } from "../stores/workspace-storage"
import { normalizeWorkspaceSettings, type WorkspaceSettings } from "./settings-model"

type SettingsStore = {
  settings: WorkspaceSettings
  previewPalette: string | null
  setPreviewPalette: (palette: string | null) => void
  updateSettings: (patch: Partial<WorkspaceSettings>) => void
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: normalizeWorkspaceSettings(initialWorkspace.settings),
  previewPalette: null,
  setPreviewPalette: (previewPalette) => set({ previewPalette }),
  updateSettings: (patch) => set(({ settings }) => ({ settings: { ...settings, ...patch } })),
}))

useSettingsStore.subscribe(({ settings }, previous) => {
  if (settings !== previous.settings) saveWorkspace({ settings })
})
