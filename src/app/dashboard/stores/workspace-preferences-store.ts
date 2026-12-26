import { create } from "zustand"
import type { TaskView } from "../task-model"
import { initialWorkspace, saveWorkspace } from "./workspace-storage"

type WorkspacePreferencesStore = {
  defaultView: TaskView
  setDefaultView: (defaultView: TaskView) => void
}

export const useWorkspacePreferencesStore = create<WorkspacePreferencesStore>((set) => ({
  defaultView: initialWorkspace.defaultView,
  setDefaultView: (defaultView) => set({ defaultView }),
}))

useWorkspacePreferencesStore.subscribe(({ defaultView }, previous) => {
  if (defaultView !== previous.defaultView) saveWorkspace({ defaultView })
})
