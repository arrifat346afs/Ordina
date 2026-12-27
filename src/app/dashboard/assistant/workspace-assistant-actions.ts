import { useBookmarksStore } from "../stores/bookmarks-store"
import { useNotesStore } from "../stores/notes-store"
import { useTasksStore } from "../stores/tasks-store"
import { useTimeBlocksStore } from "../stores/time-blocks-store"
import type { Task } from "../task-model"
import type { AssistantAction, AssistantChange } from "./workspace-assistant-model"

export function applyAssistantActions(actions: readonly AssistantAction[]): AssistantChange[] {
  const tasks: Task[] = []
  const changes = actions.map((action): AssistantChange => {
    switch (action.kind) {
      case "task": {
        const { kind, checklist, ...fields } = action
        tasks.push({ ...fields, id: crypto.randomUUID(), notes: "", checklist: checklist.map((label) => ({ id: crypto.randomUUID(), label, checked: false })) })
        return { title: action.title, destination: "Tasks" }
      }
      case "note": {
        const { project, title, body } = action
        useNotesStore.getState().addNote(project, { title, body })
        return { title, destination: "Notes" }
      }
      case "event": {
        const { kind, ...event } = action
        useTimeBlocksStore.getState().saveBlock({ ...event, id: crypto.randomUUID() })
        return { title: event.title, destination: "Calendar" }
      }
      case "bookmark": {
        const { title, url, description, tags } = action
        const bookmarks = useBookmarksStore.getState()
        const name = action.collection?.toLowerCase()
        const collection = name && bookmarks.workspace.collections.find(({ name: existing }) => existing.toLowerCase() === name)
        if (name && !collection) return { title: title || url, destination: "Bookmarks", error: `No bookmark collection named “${action.collection}”.` }
        const result = bookmarks.addBookmark({ title, url, description, tags, notes: "", collectionId: collection ? collection.id : null, imageDataUrl: null, faviconDataUrl: null })
        const change = { title: title || url, destination: collection ? `Bookmarks / ${collection.name}` : "Bookmarks" }
        return result.error ? { ...change, error: result.error } : change
      }
    }
  })
  if (tasks.length) useTasksStore.getState().addTasks(...tasks)
  return changes
}
