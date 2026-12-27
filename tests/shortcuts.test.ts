import { expect, test } from "bun:test"
import { normalizeWorkspaceSettings } from "../src/app/dashboard/settings/settings-model"

const legacy = { todaySearch: "Mod+K", notesSearch: "Mod+Shift+K", bookmarkSearch: "Mod+Alt+K", sidebar: "Mod+B" }

test("existing workspaces get the new AI chat binding without changing other shortcuts", () => {
  expect(normalizeWorkspaceSettings({ shortcuts: legacy }).shortcuts).toEqual({ ...legacy, aiChat: "Mod+Alt+A" })
})

test("the AI chat default does not displace an existing binding", () => {
  const shortcuts = normalizeWorkspaceSettings({ shortcuts: { ...legacy, todaySearch: "Mod+Alt+A" } }).shortcuts
  expect(shortcuts).toMatchObject({ ...legacy, todaySearch: "Mod+Alt+A" })
  expect(shortcuts.aiChat).not.toBe("Mod+Alt+A")
  expect(new Set(Object.values(shortcuts)).size).toBe(5)
})

test("an explicitly customized AI chat binding survives loading", () => {
  expect(normalizeWorkspaceSettings({ shortcuts: { ...legacy, aiChat: "Mod+Alt+M" } }).shortcuts.aiChat).toBe("Mod+Alt+M")
})
