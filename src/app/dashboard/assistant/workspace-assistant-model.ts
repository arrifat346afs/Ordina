import { z } from "zod"
import { bookmarkTags, maxBookmarkDescription, maxBookmarkTitle, maxCollectionName, normalizeBookmarkUrl } from "../bookmarks/bookmark-model"
import { dateKey, lanes, priorities, projects, type WorkspacePage } from "../task-model"

export const maxAssistantRequest = 4000
const maxActions = 8
const title = z.string().trim().min(1).max(300)
const project = z.enum(projects)
const date = z.iso.date().refine((value) => value >= "0001-01-01")
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).transform((value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3)))
const status = z.enum(lanes.map(({ id }) => id))
const event = z.strictObject({
  kind: z.literal("event"), title, date,
  start: time.optional(), end: z.union([time, z.literal("24:00").transform(() => 1440)]).optional(),
  project: project.optional(),
}).refine(({ start, end }) => start === undefined ? end === undefined : end !== undefined && end > start)
  .transform(({ start, end, ...fields }) => ({ ...fields, allDay: start === undefined, start: start ?? 0, end: end ?? 1440 }))
const action = z.union([
  z.strictObject({
    kind: z.literal("task"), title, description: z.string().trim().max(8000).default(""),
    project: project.default("Personal"), priority: z.enum(priorities).default("Medium"), status: status.default("inbox"),
    due: z.union([date, z.literal("")]).default(""), checklist: z.array(z.string().trim().min(1).max(300)).max(24).default([]),
  }),
  z.strictObject({ kind: z.literal("note"), title, project: project.default("Personal"), body: z.string().max(16000).default("") }),
  event,
  z.strictObject({
    kind: z.literal("bookmark"), title: z.string().trim().max(maxBookmarkTitle).default(""),
    url: z.string().transform((value, context) => {
      const url = normalizeBookmarkUrl(value)
      if (url) return url
      context.addIssue({ code: "custom", message: "Expected an HTTP or HTTPS bookmark URL." })
      return z.NEVER
    }),
    description: z.string().trim().max(maxBookmarkDescription).default(""),
    tags: z.array(z.string().max(60)).max(32).default([]).transform(bookmarkTags),
    collection: z.string().trim().min(1).max(maxCollectionName).optional(),
  }),
])

const reply = z.strictObject({ message: z.string().trim().min(1).max(8000), actions: z.array(action).max(maxActions) })
export type AssistantAction = z.output<typeof action>
export type AssistantReply = z.output<typeof reply>
export type AssistantChange = { title: string; destination: string; error?: string }
export type AssistantTurn = { role: "user" | "assistant"; text: string; changes?: AssistantChange[]; error?: boolean }

const weekday = new Intl.DateTimeFormat("en", { weekday: "long" })

export function workspaceAssistantPrompt(request: string, now: Date, context: { page: WorkspacePage; history: readonly AssistantTurn[] }) {
  const history = context.history.slice(-8).map(({ role, text, changes }) => ({
    role,
    text: (changes?.length ? `${changes.map(({ title, destination, error }) => error ? `Not added: ${title} (${error})` : `Added to ${destination}: ${title}`).join("\n")}\n${text}` : text).slice(0, 1500),
  }))
  return `You are the local workspace assistant for Ordina. Today is ${weekday.format(now)}, ${dateKey(now)} in the user's local calendar. The current page is ${context.page}.
Answer questions or return create actions. Ordina automatically creates the records in a valid actions array without asking for confirmation. Return actions only when the latest request explicitly asks to add records or completes an earlier request that was waiting for details. For questions, previews, brainstorming, or requests to edit or delete existing records, return no actions. Do not repeat earlier successful additions without a new request. Do not guess missing required details or claim a record was added; Ordina reports the actual result.
Return only one JSON object. Put the short string "message" first, followed by the "actions" array of up to ${maxActions} entries. Use an empty array to answer or ask for clarification. Use the current page only to clarify references such as "here"; it does not override the requested destination. Omit optional fields that are not needed. Use the following action formats:
- {"kind":"task","title":"…","description":"…","project":"Personal","priority":"Medium","status":"inbox","due":"YYYY-MM-DD","checklist":["…"]}: only title is required after kind. Priority: ${priorities.join(", ")}. Status: ${status.options.join(", ")}.
- {"kind":"note","title":"…","body":"Markdown text","project":"Personal"}: only title is required after kind.
- {"kind":"event","title":"…","date":"YYYY-MM-DD","start":"09:00","end":"10:00","project":"Personal"}: title and date are required. Use local 24-hour times, end after start. Omit both times only for an all-day event. Ask for clarification if a timed event lacks a time or date.
- {"kind":"bookmark","url":"https://example.com","title":"…","description":"…","tags":["…"],"collection":"…"}: only URL is required after kind. Use links provided by the user; do not invent addresses. Include an existing collection name only when requested.
Use only these project names: ${projects.join(", ")}.
Recent chat and actual results: ${JSON.stringify(history)}
User request: ${JSON.stringify(request)}`
}

export function parseAssistantReply(raw: string): AssistantReply {
  const text = raw.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)
  if (!fenced && !/^(?:\{|\[|```)/.test(text) && text.length > 0 && text.length <= 8000) {
    return { message: text, actions: [] }
  }

  let value: unknown
  try { value = JSON.parse(fenced?.[1] ?? text) } catch {
    throw new Error("The model did not return a valid response. Try rephrasing the request.")
  }
  const validated = reply.safeParse(value)
  if (!validated.success) throw new Error("The model returned an unsupported action or invalid details. Try rephrasing the request.")
  return validated.data
}
