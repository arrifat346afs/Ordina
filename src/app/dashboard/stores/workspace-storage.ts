import { invoke, isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { z } from "zod"
import { create } from "zustand"
import { emptyBookmarks, isBookmarkWorkspace, type BookmarkWorkspace } from "../bookmarks/bookmark-model"
import type { Note } from "../notes/note-model"
import { defaultSettings, normalizeWorkspaceSettings, type WorkspaceSettings } from "../settings/settings-model"
import { lanes, priorities, projects, views, type Task, type TaskView } from "../task-model"
import { seedTasks } from "../task-seed"
import type { TimeBlock } from "../today/today-model"

const storageKey = "ordina.workspace.v1"
export const isDesktop = isTauri()
type SavedWorkspace = {
  tasks: Task[]
  notes: Note[]
  blocks: TimeBlock[]
  bookmarks: BookmarkWorkspace
  settings: WorkspaceSettings
  defaultView: TaskView
}

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((key) => {
  const date = new Date(`${key}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key
}, "Invalid date")
const stamp = z.union([localDate, z.iso.datetime()])
const project = z.enum(projects)
const status = z.enum(lanes.map(({ id }) => id))
const task = z.object({
  id: z.string(), title: z.string(), description: z.string(), project, status,
  priority: z.enum(priorities), due: z.union([localDate, z.literal("")]),
  previousStatus: status.exclude(["done"]).optional(),
  checklist: z.array(z.object({ id: z.string(), label: z.string(), checked: z.boolean() })),
  notes: z.string(), relatedNote: z.object({ title: z.string(), updated: localDate, body: z.string() }).optional(),
  noteSource: z.object({ id: z.string(), item: z.string() }).optional(), bookmarked: z.boolean().optional(),
})
const note = z.object({ id: z.string(), project, title: z.string(), body: z.string(), updated: stamp })
const eventSlot = z.object({ date: localDate, start: z.number().int().min(0).max(1439), end: z.number().int().min(1).max(1440) })
const block = eventSlot.extend({
  id: z.string(), title: z.string(),
  allDay: z.boolean().optional(), repeat: z.enum(["daily", "weekly", "monthly", "yearly"]).optional(),
  reminder: z.number().int().min(0).max(1440).optional(),
  color: z.enum(["neutral", "focus", "personal", "planning", "important"]).optional(),
  project: project.optional(),
  exceptions: z.record(localDate, eventSlot.refine((slot) => slot.end > slot.start, "Invalid rescheduled event times").nullable()).optional(),
}).refine((value) => value.end > value.start, "Invalid event times")
const schema = z.object({
  tasks: z.array(task), notes: z.array(note).default([]), blocks: z.array(block).default([]),
  bookmarks: z.custom<BookmarkWorkspace>(isBookmarkWorkspace, "Invalid bookmark library").default(emptyBookmarks),
  settings: z.unknown().optional(), defaultView: z.enum(views).default("Board"),
})

export function parseWorkspace(raw: string, legacyTheme?: unknown): SavedWorkspace {
  let value: unknown
  try { value = JSON.parse(raw) } catch { throw new Error("This is not a valid workspace JSON file.") }
  const checked = schema.safeParse(value)
  if (!checked.success) {
    const issue = checked.error.issues[0]
    throw new Error(`Invalid workspace data${issue.path.length ? ` at ${issue.path.join(".")}` : ""}: ${issue.message}`)
  }
  const { settings, blocks, ...rest } = checked.data
  return { ...rest, blocks, settings: normalizeWorkspaceSettings(settings, legacyTheme) }
}

function defaults(tasks: Task[] = []): SavedWorkspace {
  return { tasks, notes: [], blocks: [], bookmarks: emptyBookmarks, settings: defaultSettings, defaultView: "Board" }
}

let browserReadFailed = false

function loadBrowser(): SavedWorkspace {
  try {
    const raw = localStorage.getItem(storageKey)
    const legacyTheme = localStorage.getItem("ordina.theme")
    if (!raw) return { ...defaults(seedTasks), settings: normalizeWorkspaceSettings(undefined, legacyTheme) }
    return parseWorkspace(raw, legacyTheme)
  } catch {
    browserReadFailed = true
    return defaults(seedTasks)
  }
}

export let initialWorkspace = loadBrowser()
export const useWorkspaceStorageError = create<boolean>(() => !isDesktop && browserReadFailed)
let snapshot = initialWorkspace
let desktopReady = false
let revision = 0
let written = 0
let queue = Promise.resolve()

export async function prepareWorkspace() {
  if (!isDesktop) return
  try {
    const raw = await invoke<string | null>("read_workspace")
    if (raw !== null) initialWorkspace = snapshot = parseWorkspace(raw)
    else {
      if (browserReadFailed) throw new Error("Legacy storage could not be read. Import a workspace or select a different folder.")
      await invoke("write_workspace", { raw: JSON.stringify(snapshot) })
    }
    desktopReady = true
  } catch (error) {
    console.error("Unable to load the local workspace", error)
    useWorkspaceStorageError.setState(true, true)
  }

  const backup = () => { if (desktopReady) void invoke("backup_workspace", { automatic: true }).catch((error) => console.error("Automatic backup failed", error)) }
  backup()
  window.setInterval(backup, 60_000)
  await listen("tray-quit-requested", async () => {
    try {
      await flushWorkspace()
      await invoke("quit_workspace")
    } catch (error) {
      console.error("Unable to save workspace before quitting", error)
    }
  }).catch((error) => console.error("Could not monitor tray quit", error))

  let closing = false
  await listen("workspace-close-requested", async () => {
    if (closing) return
    closing = true
    try {
      while (revision !== written) await flushWorkspace()
    } catch (error) {
      console.error("Unable to save workspace before closing", error)
    }
    try {
      await invoke("close_workspace_window", { unsaved: revision !== written })
    } catch (error) {
      console.error("Could not close the workspace window", error)
    } finally {
      closing = false
    }
  }).catch((error) => console.error("Could not monitor window closing", error))
}

export function saveWorkspace(patch: Partial<SavedWorkspace>) {
  snapshot = { ...snapshot, ...patch }
  if (!isDesktop) {
    if (browserReadFailed) return
    try {
      localStorage.setItem(storageKey, serializeWorkspace())
      useWorkspaceStorageError.setState(false, true)
    } catch {
      useWorkspaceStorageError.setState(true, true)
    }
    return
  }
  const target = ++revision
  queue = queue.catch(() => {}).then(async () => {
    if (target === revision && desktopReady) await writePendingWorkspace()
  })
  void queue.catch((error) => console.error("Unable to save workspace", error))
}

async function writePendingWorkspace() {
  const target = revision
  if (target === written) return
  if (!desktopReady) throw new Error("The current workspace is unavailable. Export your changes before leaving it.")
  try {
    await invoke("write_workspace", { raw: serializeWorkspace() })
    written = target
    useWorkspaceStorageError.setState(false, true)
  } catch (error) {
    useWorkspaceStorageError.setState(true, true)
    throw error
  }
}

export function serializeWorkspace() { return JSON.stringify(snapshot) }
export function serializeEmptyWorkspace() { return JSON.stringify(defaults()) }
export function flushWorkspace() {
  if (isDesktop) {
    queue = queue.catch(() => {}).then(writePendingWorkspace)
    return queue
  }
  if (useWorkspaceStorageError.getState()) return Promise.reject(new Error("Changes could not be saved to this browser."))
  return Promise.resolve()
}

let changingWorkspace = false

export async function changeDesktopWorkspace(operation: () => Promise<unknown>) {
  if (changingWorkspace) throw new Error("Another workspace change is in progress.")
  changingWorkspace = true
  const change = queue.catch(() => {}).then(async () => {
    do {
      await writePendingWorkspace()
    } while (revision !== written)
    await operation()
    // Writes queued by this window must not reach the workspace that is about to load.
    desktopReady = false
    window.location.reload()
  })
  queue = change
  try { await change } catch (error) { changingWorkspace = false; throw error }
}

export async function replaceWorkspace(raw: string) {
  const data = JSON.stringify(parseWorkspace(raw))
  if (isDesktop) {
    await changeDesktopWorkspace(() => invoke("replace_workspace", { raw: data }))
  } else {
    localStorage.setItem(storageKey, data)
    window.location.reload()
  }
}
