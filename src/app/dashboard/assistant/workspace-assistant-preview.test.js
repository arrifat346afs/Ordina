import { expect, test } from "bun:test"
import { createAssistantReplyPreview } from "./workspace-assistant-preview"

test("shows only the decoded message across split fences, keys, and string escapes", () => {
  const preview = createAssistantReplyPreview()
  expect(preview(" \n`")).toBe("")
  expect(preview("``J")).toBe("")
  expect(preview('sOn\n{"mes\\u00')).toBe("")
  expect(preview('73age"   : "   Hello\\')).toBe("Hello")
  expect(preview('" there\\\\ path\\nNext \\uD8')).toBe('" there\\ path\nNext ')
  expect(preview("3D\\uDE")).toBe("")
  expect(preview('00!", "actions": [')).toBe("😀!")
  expect(preview('{"kind":"task","title":"Not previewed"}]}\n```')).toBe("")
})

test("ignores nested fields, skipped strings, and non-string root values", () => {
  const preview = createAssistantReplyPreview()
  expect(preview('{"actions":[{"message":"secret \\"} ], ","nested":{"message":"hidden"}}],')).toBe("")
  expect(preview('"other":null,"message" : "  Root')).toBe("Root")
  expect(preview(' answer"}')).toBe(" answer")
  const nonString = createAssistantReplyPreview()
  expect(nonString('{"message":{"message":"hidden"}}')).toBe("")
})

test("streams plain text immediately and does not mistake one or two backticks for a fence", () => {
  const plain = createAssistantReplyPreview()
  expect(plain("  \nFirst")).toBe("First")
  expect(plain(" line\nSecond")).toBe(" line\nSecond")
  for (const ticks of ["`", "``"]) {
    const preview = createAssistantReplyPreview()
    expect(preview(ticks)).toBe("")
    expect(preview("inline")).toBe(`${ticks}inline`)
  }
})

test("suppresses arrays and unsupported fences, and allows an unlabelled object fence", () => {
  for (const start of ["[", "```js", "```\n["]) {
    const preview = createAssistantReplyPreview()
    expect(preview(start)).toBe("")
    expect(preview('{"message":"hidden"}')).toBe("")
  }
  const preview = createAssistantReplyPreview()
  expect(preview("```\n  ")).toBe("")
  expect(preview('{"message":"Readable"}')).toBe("Readable")
})

test("stops on bad escapes and never displays isolated surrogate units", () => {
  const preview = createAssistantReplyPreview()
  expect(preview('{"message":"\\uD800A\\uDC00B\\u12')).toBe("AB")
  expect(preview('xx ignored"}')).toBe("")
  const invalid = createAssistantReplyPreview()
  expect(invalid('{"message":"Visible\\q hidden"}')).toBe("Visible")
  const literal = createAssistantReplyPreview()
  expect(literal('{"message":"A\ud83d')).toBe("A")
  expect(literal('\ude00B"}')).toBe("😀B")
})

test("caps plain and structured previews at 8000 UTF-16 units without cutting a pair", () => {
  const plain = createAssistantReplyPreview()
  expect(plain("x".repeat(7998))).toHaveLength(7998)
  expect(plain("😀rest")).toBe("😀")
  expect(plain("more")).toBe("")
  const structured = createAssistantReplyPreview()
  expect(structured(`{"message":"${"x".repeat(7999)}`)).toHaveLength(7999)
  expect(structured('\\uD83D\\uDE00rest"}')).toBe("")
})
