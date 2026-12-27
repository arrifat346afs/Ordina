import { expect, test } from "bun:test"
import { applyAssistantActions } from "../src/app/dashboard/assistant/workspace-assistant-actions"
import { parseAssistantReply, workspaceAssistantPrompt } from "../src/app/dashboard/assistant/workspace-assistant-model"
import { useBookmarksStore } from "../src/app/dashboard/stores/bookmarks-store"
import { useNotesStore } from "../src/app/dashboard/stores/notes-store"
import { useTasksStore } from "../src/app/dashboard/stores/tasks-store"
import { useTimeBlocksStore } from "../src/app/dashboard/stores/time-blocks-store"
import { matchesTask } from "../src/app/dashboard/task-model"
import { seedTasks } from "../src/app/dashboard/task-seed"

const reply = (actions: unknown[]) => JSON.stringify({ message: "Here are the requested items.", actions })

test("decodes fenced responses into canonical workspace records", () => {
  const drafts = parseAssistantReply(`\`\`\`json\n${reply([
    { kind: "task", title: "  Review launch checklist ", project: "Work", priority: "High", due: "2028-02-29", checklist: ["  Review owners "] },
    { kind: "note", title: "Launch notes", body: "## Open questions\n\n- Who reviews?" },
    { kind: "event", title: "Final review", date: "2028-02-29", start: "23:00", end: "24:00" },
    { kind: "event", title: "Launch", date: "2028-03-01" },
    { kind: "bookmark", title: "Checklist", url: "EXAMPLE.com/launch", tags: ["QA", "qa"] },
  ])}\n\`\`\``)
  expect(drafts.actions).toEqual([
    { kind: "task", title: "Review launch checklist", project: "Work", priority: "High", due: "2028-02-29", checklist: ["Review owners"], description: "", status: "inbox" },
    { kind: "note", title: "Launch notes", project: "Personal", body: "## Open questions\n\n- Who reviews?" },
    { kind: "event", title: "Final review", date: "2028-02-29", start: 1380, end: 1440, allDay: false },
    { kind: "event", title: "Launch", date: "2028-03-01", start: 0, end: 1440, allDay: true },
    { kind: "bookmark", title: "Checklist", url: "https://example.com/launch", description: "", tags: ["QA"] },
  ])
})

test.each([
  [{ kind: "delete_task", title: "Delete all" }],
  [{ kind: "task", title: "Unexpected fields", command: "shell" }],
  [{ kind: "task", title: "Impossible date", due: "2027-02-29" }],
  [{ kind: "task", title: "No such workspace project", project: "Unknown" }],
  [{ kind: "task", title: "  " }],
  [{ kind: "event", title: "Backwards", date: "2028-02-29", start: "13:00", end: "12:00" }],
  [{ kind: "event", title: "Missing start", date: "2028-02-29", end: "09:00" }],
  [{ kind: "event", title: "Impossible time", date: "2028-02-29", start: "08:60", end: "09:00" }],
  [{ kind: "bookmark", url: "javascript:alert(1)" }],
  [{ kind: "bookmark", url: "https://user:secret@example.com" }],
])("rejects the entire response when a proposal is out of bounds (%j)", (invalid) => {
  expect(() => parseAssistantReply(reply([{ kind: "note", title: "Otherwise valid" }, invalid])))
    .toThrow("unsupported action or invalid details")
})

test("returns plain answers without proposing a change and rejects truncated action JSON", () => {
  expect(parseAssistantReply("Which day should I use?")).toEqual({ message: "Which day should I use?", actions: [] })
  expect(() => parseAssistantReply('{"message":"Drafted","actions":[')).toThrow("did not return a valid response")
  expect(() => parseAssistantReply(reply(Array.from({ length: 9 }, () => ({ kind: "task", title: "Extra draft" })))))
    .toThrow("unsupported action or invalid details")
})

test("follow-ups include recent chat, the active page, and what was actually added", () => {
  const request = 'Book it for tomorrow: "Review"\nwith the team'
  const prompt = workspaceAssistantPrompt(request, new Date(2026, 11, 27, 23, 30), {
    page: "Calendar",
    history: [
      { role: "assistant", text: "Earlier conversation that is no longer in context." },
      ...Array.from({ length: 6 }, () => ({ role: "user" as const, text: "Another request." })),
      { role: "assistant", text: "The meeting note is ready.", changes: [{ title: "Meeting notes", destination: "Notes" }] },
      { role: "assistant", text: "When should I schedule the review?" },
    ],
  })
  expect(prompt).toContain("Sunday, 2026-12-27")
  expect(prompt).toContain("The current page is Calendar")
  expect(prompt).toContain("When should I schedule the review?")
  expect(prompt).toContain("Added to Notes: Meeting notes")
  expect(prompt).not.toContain("Earlier conversation that is no longer in context.")
  expect(prompt).toEndWith(`User request: ${JSON.stringify(request)}`)
})

test("a chat response immediately creates records in each requested destination", () => {
  const { tasks } = useTasksStore.getState()
  const { notes } = useNotesStore.getState()
  const { blocks } = useTimeBlocksStore.getState()
  const { workspace, saveCollection } = useBookmarksStore.getState()
  try {
    const { id: collectionId } = saveCollection("Chat launch links")
    const { actions } = parseAssistantReply(reply([
      { kind: "task", title: "Chat launch task", project: "Work", priority: "High", checklist: ["Confirm owner"] },
      { kind: "note", title: "Chat launch notes", body: "# Owners" },
      { kind: "event", title: "Chat launch review", date: "2028-02-29", start: "08:30", end: "09:00" },
      { kind: "bookmark", url: "https://example.com/chat-launch", collection: "chat launch links" },
    ]))
    expect(applyAssistantActions(actions)).toEqual([
      { title: "Chat launch task", destination: "Tasks" },
      { title: "Chat launch notes", destination: "Notes" },
      { title: "Chat launch review", destination: "Calendar" },
      { title: "https://example.com/chat-launch", destination: "Bookmarks / Chat launch links" },
    ])
    expect(useTasksStore.getState().tasks.at(-1)).toMatchObject({ title: "Chat launch task", project: "Work", priority: "High", checklist: [{ label: "Confirm owner", checked: false }] })
    expect(useNotesStore.getState().notes.at(-1)).toMatchObject({ title: "Chat launch notes", body: "# Owners" })
    expect(useTimeBlocksStore.getState().blocks.at(-1)).toMatchObject({ title: "Chat launch review", date: "2028-02-29", start: 510, end: 540, allDay: false })
    expect(useBookmarksStore.getState().workspace.bookmarks.at(-1)).toMatchObject({ url: "https://example.com/chat-launch", collectionId })

    const result = applyAssistantActions(parseAssistantReply(reply([
      { kind: "bookmark", url: "https://example.com/chat-launch" },
      { kind: "bookmark", url: "https://example.com/missing-target", collection: "Missing collection" },
    ])).actions)
    expect(result.map(({ error }) => error)).toEqual(["This URL is already bookmarked.", "No bookmark collection named “Missing collection”."])
    expect(useBookmarksStore.getState().workspace.bookmarks.at(-1)?.url).toBe("https://example.com/chat-launch")
    expect(useBookmarksStore.getState().workspace.bookmarks.length).toBe(workspace.bookmarks.length + 1)
  } finally {
    useTasksStore.setState({ tasks })
    useNotesStore.setState({ notes })
    useTimeBlocksStore.setState({ blocks })
    useBookmarksStore.setState({ workspace })
  }
})

test("unified task search still finds checklist items and detail notes", () => {
  const task = { ...seedTasks[0], notes: "Offline archive notes", checklist: [{ id: "1", label: "Review Owner", checked: false }] }
  expect(matchesTask(task, "review owner")).toBe(true)
  expect(matchesTask(task, "archive notes")).toBe(true)
  expect(matchesTask(task, "missing item")).toBe(false)
})
