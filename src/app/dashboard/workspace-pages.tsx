import { SparklesIcon } from "lucide-react"
import { TaskList } from "./task-board"
import { dateKey, type Task } from "./task-model"
import { WorkspaceHeading } from "./workspace-heading"

export function TaskAssistantPage({ tasks, selectedId, onSelect, onComplete }: {
  tasks: readonly Task[]; selectedId: string | null; onSelect: (id: string) => void; onComplete: (id: string) => void
}) {
  const today = dateKey(new Date())
  const attention = tasks.filter((task) => task.status !== "done" && ((task.due && task.due <= today) || task.priority === "High"))
  attention.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"))
  return <>
    <header className="workspace-toolbar"><WorkspaceHeading title="Task Assistant" icon={SparklesIcon} /></header>
    <div className="workspace-content secondary-content">
      <section className="workspace-box"><h2>Needs attention</h2><p>Open tasks that are due today, overdue, or high priority. Sorted by due date.</p><TaskList tasks={attention} selectedId={selectedId} onSelect={onSelect} onComplete={onComplete} empty="Nothing needs attention right now." /></section>
    </div>
  </>
}
