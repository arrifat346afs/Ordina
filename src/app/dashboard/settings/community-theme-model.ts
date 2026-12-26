import { z } from "zod"

const themeSlug = "[a-z0-9]+(?:-[a-z0-9]+)*"
const themeId = z.string().max(128).regex(new RegExp(`^tweakcn-${themeSlug}$`))
const colorTokens = new Set([
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground",
  "primary", "primary-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground",
  "accent", "accent-foreground", "destructive", "destructive-foreground", "border", "input", "ring",
  "chart-1", "chart-2", "chart-3", "chart-4", "chart-5",
  "sidebar", "sidebar-foreground", "sidebar-primary", "sidebar-primary-foreground",
  "sidebar-accent", "sidebar-accent-foreground", "sidebar-border", "sidebar-ring",
])
// Registry colors are literal values. Never import CSS expressions, rules, or remote assets.
const color = z.string().trim().max(100).regex(
  /^(?:#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})|(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color)\((?:(?:srgb(?:-linear)?|display-p3|rec2020|a98-rgb|prophoto-rgb|xyz(?:-d50|-d65)?) )?[-+.\d%,/e\s]+\))$/i,
)
const radius = z.string().trim().max(20).regex(/^(?:0|(?:\d+|\d*\.\d+)(?:px|rem|em))$/)
const mode = z.object({ background: color, foreground: color }).catchall(z.unknown()).transform((values) => {
  const tokens: Record<string, string> = {}
  for (const [name, value] of Object.entries(values)) {
    const schema = name === "radius" ? radius : colorTokens.has(name) ? color : undefined
    const result = schema?.safeParse(value)
    if (result?.success) tokens[name] = result.data
  }
  return tokens
})
const modes = z.object({ light: mode, dark: mode })
const label = z.string().trim().min(1).max(100)
const communityTheme = modes.extend({ id: themeId, label })
const registryTheme = z.object({ name: label, type: z.literal("registry:style"), cssVars: modes })

export type CommunityTheme = z.infer<typeof communityTheme>
export const communityThemesSchema = z.array(communityTheme.nullable().catch(null)).catch([])
  .transform((themes) => [...new Map(themes.flatMap((theme) => theme ? [[theme.id, theme] as const] : [])).values()])

export function parseCommunityRegistry(id: string, data: unknown): CommunityTheme {
  const result = registryTheme.safeParse(data)
  if (!result.success) throw new Error("This link did not return a compatible light and dark TweakCN palette.")
  const { name, cssVars } = result.data
  return { id, label: name, ...cssVars }
}
