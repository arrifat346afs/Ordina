import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react"
import { BoldIcon, CodeIcon, ItalicIcon, LinkIcon, ListIcon, ListOrderedIcon, ListTodoIcon, QuoteIcon, Redo2Icon, StrikethroughIcon, UnderlineIcon, Undo2Icon, type LucideIcon } from "lucide-react"
import { useState, type FormEvent, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { editorFontFamilies } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { noteExtensions } from "./note-format"

const blockStyles = [
  { value: "paragraph", label: "Normal" },
  { value: "heading2", label: "Heading 2" },
  { value: "heading3", label: "Heading 3" },
] as const

const formatButtons = [
  { mark: "bold", label: "Bold", icon: BoldIcon, run: (editor: Editor) => editor.chain().focus().toggleBold().run() },
  { mark: "italic", label: "Italic", icon: ItalicIcon, run: (editor: Editor) => editor.chain().focus().toggleItalic().run() },
  { mark: "underline", label: "Underline", icon: UnderlineIcon, run: (editor: Editor) => editor.chain().focus().toggleUnderline().run() },
  { mark: "strike", label: "Strikethrough", icon: StrikethroughIcon, run: (editor: Editor) => editor.chain().focus().toggleStrike().run() },
  { mark: "bulletList", label: "Bulleted list", icon: ListIcon, run: (editor: Editor) => editor.chain().focus().toggleBulletList().run() },
  { mark: "orderedList", label: "Numbered list", icon: ListOrderedIcon, run: (editor: Editor) => editor.chain().focus().toggleOrderedList().run() },
  { mark: "taskList", label: "Checklist", icon: ListTodoIcon, run: (editor: Editor) => editor.chain().focus().toggleTaskList().run() },
  { mark: "blockquote", label: "Quote", icon: QuoteIcon, run: (editor: Editor) => editor.chain().focus().toggleBlockquote().run() },
  { mark: "code", label: "Inline code", icon: CodeIcon, run: (editor: Editor) => editor.chain().focus().toggleCode().run() },
] as const

function FormatButton({ icon: Icon, label, pressed, disabled, onClick }: {
  icon: LucideIcon; label: string; pressed?: boolean; disabled?: boolean; onClick: () => void
}) {
  return (
    <Button type="button" variant={pressed ? "secondary" : "ghost"} size="icon-sm" aria-label={label} aria-pressed={pressed} title={label} disabled={disabled} onClick={onClick}>
      <Icon />
    </Button>
  )
}

export function NoteEditor({ body, onChange, children }: { body: string; onChange: (body: string) => void; children: ReactNode }) {
  const [link, setLink] = useState<string | null>(null)
  const { defaultBlock, spellcheck, editorFont, editorFontSize } = useSettingsStore((state) => state.settings)
  const starterLevel = defaultBlock === "heading2" ? 2 : defaultBlock === "heading3" ? 3 : null
  const starterHeading = !body && starterLevel !== null
  const editor = useEditor({
    extensions: noteExtensions,
    content: starterHeading ? { type: "doc", content: [{ type: "heading", attrs: { level: starterLevel } }] } : body,
    contentType: starterHeading ? undefined : "markdown",
    editorProps: { attributes: {
      class: "note-rich-text",
      role: "textbox",
      "aria-label": "Note body",
      "aria-multiline": "true",
      spellcheck: String(spellcheck),
      style: `font-family:${editorFontFamilies[editorFont]};font-size:${editorFontSize}px`,
    } },
    onUpdate: ({ editor }) => onChange(editor.getMarkdown()),
  })
  const formatting = useEditorState({
    editor,
    selector: ({ editor }) => editor ? {
      block: editor.isActive("heading", { level: 2 }) ? "heading2" : editor.isActive("heading", { level: 3 }) ? "heading3" : "paragraph",
      marks: formatButtons.map(({ mark }) => editor.isActive(mark)),
      link: editor.isActive("link"),
      undo: editor.can().undo(),
      redo: editor.can().redo(),
    } : null,
  })

  function saveLink(event: FormEvent) {
    event.preventDefault()
    if (!editor || link === null) return
    const address = link.trim()
    const command = editor.chain().focus()
    if (!address) command.extendMarkRange("link").unsetLink().run()
    else if (editor.state.selection.empty && !editor.isActive("link")) {
      command.insertContent({ type: "text", text: address, marks: [{ type: "link", attrs: { href: address } }] }).run()
    } else command.extendMarkRange("link").setLink({ href: address }).run()
    setLink(null)
  }

  return (
    <>
      {editor && formatting && (
        <div className="notes-editor-toolbar" role="group" aria-label="Note formatting">
          <Select items={blockStyles} value={formatting.block} onValueChange={(value) => {
            const command = editor.chain().focus()
            if (value === "paragraph") command.setParagraph().run()
            if (value === "heading2" || value === "heading3") command.setHeading({ level: value === "heading2" ? 2 : 3 }).run()
          }}>
            <SelectTrigger aria-label="Text style" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>{blockStyles.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
          </Select>
          {formatButtons.map(({ mark, label, icon, run }, index) => <FormatButton key={mark} label={label} icon={icon} pressed={formatting.marks[index]} onClick={() => run(editor)} />)}
          <FormatButton label="Insert or edit link" icon={LinkIcon} pressed={formatting.link} onClick={() => setLink(editor.getAttributes("link").href ?? "")} />
          <FormatButton label="Undo" icon={Undo2Icon} disabled={!formatting.undo} onClick={() => editor.chain().focus().undo().run()} />
          <FormatButton label="Redo" icon={Redo2Icon} disabled={!formatting.redo} onClick={() => editor.chain().focus().redo().run()} />
        </div>
      )}
      <div className="notes-document-scroll">
        {children}
        <EditorContent editor={editor} />
      </div>
      {link !== null && <Dialog open onOpenChange={(open) => { if (!open) setLink(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit link</DialogTitle><DialogDescription>Enter a web address, or leave it blank to remove the link.</DialogDescription></DialogHeader>
          <form className="grid gap-4" onSubmit={saveLink}>
            <Input type="url" pattern="https?://.+" aria-label="Link URL" placeholder="https://example.com" value={link} onChange={(event) => setLink(event.currentTarget.value)} />
            <DialogFooter><Button type="submit">Apply link</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>}
    </>
  )
}
