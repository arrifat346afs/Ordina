import { TaskItem, TaskList } from "@tiptap/extension-list"
import { Markdown, MarkdownManager } from "@tiptap/markdown"
import StarterKit from "@tiptap/starter-kit"

export const noteExtensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: { openOnClick: false, defaultProtocol: "https" },
  }),
  TaskList,
  TaskItem.configure({ nested: true }),
  Markdown.configure({ markedOptions: { breaks: true } }),
]

const markdown = new MarkdownManager({ extensions: noteExtensions, markedOptions: { breaks: true } })
type Node = ReturnType<typeof markdown.parse>

function text(node: Node): string {
  if (node.text) return node.text
  return node.content?.map(text).join("") ?? ""
}

export function uncheckedNoteItems(body: string) {
  const items = new Set<string>()
  function visit(node: Node) {
    if (node.type === "taskItem" && node.attrs?.checked === false) {
      const label = node.content?.find((child) => child.type === "paragraph")
      const title = label ? text(label).trim() : ""
      if (title) items.add(title)
    }
    node.content?.forEach(visit)
  }
  visit(markdown.parse(body))
  return [...items]
}
