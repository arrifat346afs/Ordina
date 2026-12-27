import { z } from "zod"
import { dateKey } from "../task-model"
import { communityThemesSchema } from "./community-theme-model"

export const startupPages = ["Today", "Tasks", "Notes", "Calendar", "Bookmarks", "Settings", "Task Assistant"] as const
export const aiProviders = ["ollama", "lmstudio", "cloud", "chatgpt"] as const
export type AIProvider = (typeof aiProviders)[number]

export const providerEndpoints: Record<AIProvider, string> = {
  ollama: "http://127.0.0.1:11434",
  lmstudio: "http://127.0.0.1:1234/v1",
  cloud: "https://api.openai.com/v1",
  chatgpt: "https://api.openai.com/v1",
}

const shortcut = z.string().regex(/^Mod\+(?:Alt\+)?(?:Shift\+)?[A-Z0-9]$/)
export const defaultShortcuts = {
  todaySearch: "Mod+K", notesSearch: "Mod+Shift+K", bookmarkSearch: "Mod+Alt+K", sidebar: "Mod+B", aiChat: "Mod+Alt+A",
}
export type ShortcutAction = keyof typeof defaultShortcuts
const shortcutActions = Object.keys(defaultShortcuts) as ShortcutAction[]

const aiSettingsSchema = z.object({
  enabled: z.boolean().catch(false),
  provider: z.enum(aiProviders).catch("ollama"),
  endpoint: z.string().catch(providerEndpoints.ollama),
  model: z.string().catch(""),
  chatgptAccount: z.string().optional(),
})
export type AISettings = z.infer<typeof aiSettingsSchema>

export const signaturePalette = "ordina-signature"
const themeModeSchema = z.enum(["system", "light", "dark"])
const paletteSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const savedAppearanceSchema = z.object({
  theme: themeModeSchema.optional().catch(undefined),
  palette: paletteSchema.optional().catch(undefined),
})
const settingsSchema = z.object({
  startupPage: z.enum(startupPages).catch("Today"),
  dateFormat: z.enum(["system", "iso", "day-first", "month-first"]).catch("system"),
  timeFormat: z.enum(["system", "12h", "24h"]).catch("system"),
  firstDayOfWeek: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]).catch(0),
  notifications: z.boolean().catch(false),
  theme: themeModeSchema.catch("dark"),
  palette: paletteSchema.catch(signaturePalette),
  communityThemes: communityThemesSchema,
  accent: z.enum(["default", "gold", "blue"]).catch("default"),
  density: z.enum(["comfortable", "compact"]).catch("comfortable"),
  fontSize: z.enum(["small", "default", "large"]).catch("default"),
  sidebar: z.enum(["expanded", "collapsed"]).catch("expanded"),
  reducedMotion: z.boolean().catch(false),
  editorFont: z.enum(["system", "serif", "monospace"]).catch("system"),
  editorFontSize: z.number().int().min(12).max(24).catch(14),
  spellcheck: z.boolean().catch(true),
  autosave: z.boolean().catch(true),
  defaultBlock: z.enum(["paragraph", "heading2", "heading3"]).catch("paragraph"),
  fetchBookmarkMetadata: z.boolean().catch(true),
  ai: aiSettingsSchema.catch(() => aiSettingsSchema.parse({})),
  shortcuts: z.object({
    todaySearch: shortcut.catch(defaultShortcuts.todaySearch),
    notesSearch: shortcut.catch(defaultShortcuts.notesSearch),
    bookmarkSearch: shortcut.catch(defaultShortcuts.bookmarkSearch),
    sidebar: shortcut.catch(defaultShortcuts.sidebar),
    aiChat: shortcut.catch(defaultShortcuts.aiChat),
  }).catch(defaultShortcuts),
})

export type WorkspaceSettings = z.infer<typeof settingsSchema>
export const defaultSettings: WorkspaceSettings = settingsSchema.parse({})

export function normalizeWorkspaceSettings(value: unknown, legacyTheme?: unknown): WorkspaceSettings {
  const appearance = savedAppearanceSchema.safeParse(value)
  if (!appearance.success) {
    const { data: theme } = themeModeSchema.safeParse(legacyTheme)
    return theme ? { ...defaultSettings, theme, palette: "default" } : defaultSettings
  }
  const { theme, palette } = appearance.data
  const settings = settingsSchema.parse(value)
  settings.palette = palette ?? (theme ? "default" : signaturePalette)
  settings.theme = theme ?? (settings.palette === signaturePalette ? "dark" : "light")
  const shortcuts = { ...settings.shortcuts }
  const used = new Set<string>()
  // Keep the workspace binding when older page-specific bindings overlap.
  const unassigned = shortcutActions.filter((action) => {
    const binding = shortcuts[action]
    if (used.has(binding) || isReservedShortcut(binding, action)) return true
    used.add(binding)
    return false
  })
  for (const action of unassigned) {
    const choices = [defaultShortcuts[action], ...Object.values(defaultShortcuts), "Mod+Alt+Shift+K"]
    const binding = choices.find((choice) => !used.has(choice) && !isReservedShortcut(choice, action))!
    shortcuts[action] = binding
    used.add(binding)
  }
  return { ...settings, shortcuts }
}

export function conflictingShortcut(shortcuts: WorkspaceSettings["shortcuts"], action: ShortcutAction, binding: string): ShortcutAction | undefined {
  return shortcutActions.find((other) => other !== action && shortcuts[other] === binding)
}

// Text editing and standard browser/window shortcuts take precedence.
const reserved: Record<string, true> = {
  "Mod+A": true, "Mod+B": true, "Mod+C": true, "Mod+F": true, "Mod+I": true, "Mod+L": true, "Mod+N": true,
  "Mod+O": true, "Mod+P": true, "Mod+Q": true, "Mod+R": true, "Mod+S": true, "Mod+T": true, "Mod+U": true,
  "Mod+V": true, "Mod+W": true, "Mod+X": true, "Mod+Y": true, "Mod+Z": true, "Mod+Shift+Z": true,
}
export function isReservedShortcut(binding: string, action: ShortcutAction): boolean {
  if (action === "sidebar" && binding === defaultShortcuts.sidebar) return false
  return binding in reserved || /^Mod\+\d$/.test(binding)
}

export const editorFontFamilies: Record<WorkspaceSettings["editorFont"], string> = {
  system: "var(--font-sans)",
  serif: "var(--font-serif)",
  monospace: "var(--font-mono)",
}

export function shortcutFromEvent(event: KeyboardEvent): string | null {
  if (event.isComposing || event.getModifierState("AltGraph") || event.ctrlKey === event.metaKey) return null
  const key = /^[a-z0-9]$/i.test(event.key) ? event.key.toUpperCase() : /^(?:Key[A-Z]|Digit[0-9])$/.test(event.code) ? event.code.slice(-1) : ""
  return key ? `Mod+${event.altKey ? "Alt+" : ""}${event.shiftKey ? "Shift+" : ""}${key}` : null
}

export function matchesShortcut(event: KeyboardEvent, binding: string, allowedDialogId?: string): boolean {
  if (event.defaultPrevented || event.repeat || shortcutFromEvent(event) !== binding) return false
  const dialog = event.target instanceof Element && event.target.closest('[role="dialog"], [role="alertdialog"]')
  return !dialog || dialog.id === allowedDialogId
}

export function shortcutLabels(binding: string): { visible: string; aria: string } {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform)
  return { visible: binding.replace("Mod", mac ? "⌘" : "Ctrl").split("+").join(" + "), aria: binding.replace("Mod", mac ? "Meta" : "Control") }
}

const times = {
  system: new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }),
  "12h": new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", hourCycle: "h12" }),
  "24h": new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
}

export function formatWorkspaceTime(date: Date, format: WorkspaceSettings["timeFormat"]) {
  return times[format].format(date)
}

const defaultSystemDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })
const systemDateFormats = new WeakMap<Intl.DateTimeFormatOptions, Intl.DateTimeFormat>()
export function formatWorkspaceDate(date: Date, format: WorkspaceSettings["dateFormat"], systemOptions?: Intl.DateTimeFormatOptions) {
  if (format === "system") {
    if (!systemOptions) return defaultSystemDate.format(date)
    let formatter = systemDateFormats.get(systemOptions)
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(undefined, systemOptions)
      systemDateFormats.set(systemOptions, formatter)
    }
    return formatter.format(date)
  }
  const iso = dateKey(date)
  if (format === "iso") return iso
  const [year, month, day] = iso.split("-")
  return format === "day-first" ? `${day}/${month}/${year}` : `${month}/${day}/${year}`
}
