import { useState, type FormEvent } from "react"
import { PlusIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { DueDatePicker } from "./due-date-picker"
import { lanes, priorities, projects, type ChecklistItem, type Task, type TaskFields } from "./task-model"

type TaskDraft = TaskFields & { checklist: ChecklistItem[] }

const projectOptions = projects.map((value) => ({ value, label: value }))
const priorityOptions = priorities.map((value) => ({ value, label: value }))

function TaskSelect<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="grid gap-1">
      <span className="text-[13px] font-semibold">{label}</span>
      <Select items={options} value={value} onValueChange={(next) => { if (next !== null) onChange(next) }}>
        <SelectTrigger aria-label={label} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
}

export function TaskEditor({ task, initial, onSave, onClose }: {
  task?: Task
  initial: TaskFields
  onSave: (draft: TaskDraft) => void
  onClose: () => void
}) {
  const [fields, setFields] = useState<TaskFields>(() => {
    const { title, description, status, project, priority, due } = initial
    return { title, description, status, project, priority, due }
  })
  const [checklist, setChecklist] = useState(task?.checklist ?? [])
  const [newItem, setNewItem] = useState("")
  function change<K extends keyof TaskFields>(key: K, value: TaskFields[K]) {
    setFields((current) => ({ ...current, [key]: value }))
  }
  function appendItem() {
    const label = newItem.trim()
    if (!label) return
    setChecklist((current) => [...current, { id: crypto.randomUUID(), label, checked: false }])
    setNewItem("")
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = fields.title.trim()
    if (!title) return
    const items = checklist.map((item) => ({ ...item, label: item.label.trim() })).filter((item) => item.label)
    if (newItem.trim()) items.push({ id: crypto.randomUUID(), label: newItem.trim(), checked: false })
    onSave({ ...fields, title, description: fields.description.trim(), checklist: items })
  }

  const handleOpenChange = (open: boolean) => { if (!open) onClose() }
  const description = "Set the task details and checklist."
  const form = (
        <form className="task-editor" onSubmit={save}>
          <label>Task title<Input required value={fields.title} onChange={(event) => change("title", event.currentTarget.value)} placeholder="What needs doing?" /></label>
          <label>Description<textarea className="task-textarea" value={fields.description} onChange={(event) => change("description", event.currentTarget.value)} /></label>
          <div className="editor-grid">
            <TaskSelect label="Project" value={fields.project} options={projectOptions} onChange={(project) => change("project", project)} />
            <TaskSelect label="Priority" value={fields.priority} options={priorityOptions} onChange={(priority) => change("priority", priority)} />
            <TaskSelect label="Status" value={fields.status} options={lanes.map(({ id, label }) => ({ value: id, label }))} onChange={(status) => change("status", status)} />
            <div className="grid gap-1">
              <span className="text-[13px] font-semibold">Due date</span>
              <DueDatePicker value={fields.due} onChange={(due) => change("due", due)} />
            </div>
          </div>
          <fieldset className="editor-checklist">
            <legend>Checklist</legend>
            {checklist.map((item, index) => (
              <div key={item.id} className="editor-checklist-row">
                <Input aria-label={`Checklist item ${index + 1}`} value={item.label} onChange={(event) => {
                  const label = event.currentTarget.value
                  setChecklist((current) => current.map((entry) => entry.id === item.id ? { ...entry, label } : entry))
                }} />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove checklist item ${index + 1}`} onClick={() => setChecklist((current) => current.filter((entry) => entry.id !== item.id))}><XIcon /></Button>
              </div>
            ))}
            <div className="editor-checklist-row">
              <Input aria-label="New checklist item" placeholder="Add a checklist item" value={newItem} onChange={(event) => setNewItem(event.currentTarget.value)} onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); appendItem() }
              }} />
              <Button type="button" variant="outline" size="icon-sm" aria-label="Add checklist item" onClick={appendItem} disabled={!newItem.trim()}><PlusIcon /></Button>
            </div>
          </fieldset>
          <div className="editor-actions"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!fields.title.trim()}>{task ? "Save changes" : "Create task"}</Button></div>
        </form>
  )
 
  return task ? (
    <Sheet open onOpenChange={handleOpenChange}>
      <SheetContent className="editor-sheet">
        <SheetHeader><SheetTitle>Edit task</SheetTitle><SheetDescription>{description}</SheetDescription></SheetHeader>
        {form}
      </SheetContent>
    </Sheet>
  ) : (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent className="task-editor-dialog max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader><DialogTitle>New task</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
        {form}
      </DialogContent>
    </Dialog>
  )
}
