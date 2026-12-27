import { expect, test } from "bun:test"
import { defaultSettings, normalizeWorkspaceSettings } from "../src/app/dashboard/settings/settings-model"
import { parseWorkspace, serializeEmptyWorkspace } from "../src/app/dashboard/stores/workspace-storage"

const signatureDark = { palette: "ordina-signature", theme: "dark" }

test("missing or malformed appearance uses Signature Dark", () => {
  for (const value of [undefined, {}, null, [], "dark", { theme: "brazen", palette: "INVALID" }]) {
    expect(normalizeWorkspaceSettings(value)).toMatchObject(signatureDark)
  }
})

test("invalid appearance does not discard independent workspace settings", () => {
  expect(normalizeWorkspaceSettings({ startupPage: "Notes", theme: 4, palette: false }))
    .toMatchObject({ ...signatureDark, startupPage: "Notes" })
})

test.each([
  [{ theme: "light", palette: "default" }, { theme: "light", palette: "default" }],
  [{ theme: "dark" }, { theme: "dark", palette: "default" }],
  [{ palette: "perpetuity" }, { theme: "light", palette: "perpetuity" }],
  [{ palette: "ordina-signature" }, signatureDark],
  [{ theme: "system", palette: "tweakcn-example" }, { theme: "system", palette: "tweakcn-example" }],
  [{ theme: "system", palette: "!" }, { theme: "system", palette: "default" }],
  [{ theme: "!", palette: "perpetuity" }, { theme: "light", palette: "perpetuity" }],
])("preserves valid saved appearance fields independently (%j)", (value, expected) => {
  expect(normalizeWorkspaceSettings(value)).toMatchObject(expected)
})

test("legacy mode only supplies appearance when no workspace settings object exists", () => {
  expect(normalizeWorkspaceSettings(undefined, "light")).toMatchObject({ theme: "light", palette: "default" })
  expect(normalizeWorkspaceSettings(undefined, "bogus")).toMatchObject(signatureDark)
  expect(normalizeWorkspaceSettings({}, "light")).toMatchObject(signatureDark)
  expect(normalizeWorkspaceSettings({ theme: "dark" }, "light")).toMatchObject({ theme: "dark", palette: "default" })
  expect(parseWorkspace('{"tasks":[]}', "light").settings).toMatchObject({ theme: "light", palette: "default" })
  expect(parseWorkspace('{"tasks":[]}').settings).toMatchObject(signatureDark)
})

test("new and empty exported workspaces use Signature Dark", () => {
  expect(defaultSettings).toMatchObject(signatureDark)
  expect(JSON.parse(serializeEmptyWorkspace()).settings).toMatchObject(signatureDark)
})
