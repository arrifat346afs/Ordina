import { CalendarDaysIcon, Columns2Icon, FlagIcon, FolderIcon, FunnelIcon, ListIcon, PlusIcon, SearchIcon, SquareCheckIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { WorkspaceHeading } from "./workspace-heading"
import { ChoiceMenu } from "./task-controls"
import { lanes, priorities, projects } from "./task-model"
import { useTaskBrowsingStore } from "./stores/task-browsing-store"
const viewOptions = [{ label: "List", icon: ListIcon }, { label: "Board", icon: Columns2Icon }, { label: "Calendar", icon: CalendarDaysIcon }] as const
const projectOptions = [{ value: "all", label: "All projects" } as const, ...projects.map((value) => ({ value, label: value }))]
const priorityOptions = [{ value: "all", label: "All priorities" } as const, ...priorities.map((value) => ({ value, label: value }))]
const statusOptions = [{ value: "all", label: "All tasks" } as const, ...lanes.map(({ id, label }) => ({ value: id, label }))]

export function TaskToolbar({ onAdd }: { onAdd: () => void }) {
  const { view, setView, filters, updateFilters, searchOpen, setSearchOpen, query, setQuery } = useTaskBrowsingStore()
  return (
    <header className="workspace-toolbar">
      <WorkspaceHeading title="Tasks" icon={SquareCheckIcon}>
        <div className="workspace-search">
          {searchOpen && <Input autoFocus type="search" aria-label="Search tasks" placeholder="Search tasks…" value={query} onChange={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => {
            if (event.key === "Escape") setSearchOpen(false)
          }} />}
          <Button variant="ghost" size="icon-sm" aria-label={searchOpen ? "Close search" : "Search tasks"} onClick={() => setSearchOpen(!searchOpen)}>{searchOpen ? <XIcon /> : <SearchIcon />}</Button>
        </div>
      </WorkspaceHeading>
      <div className="toolbar-controls">
        <div className="view-switch" role="group" aria-label="Task view">
          {viewOptions.map(({ label, icon: Icon }) => <Button key={label} size="sm" variant={view === label ? "default" : "ghost"} aria-pressed={view === label} onClick={() => setView(label)}><Icon />{label}</Button>)}
        </div>
        <div className="toolbar-filters" role="group" aria-label="Task filters">
          <ChoiceMenu label="Project" value={filters.project} options={projectOptions} onChange={(project) => updateFilters({ project })}><FolderIcon /></ChoiceMenu>
          <ChoiceMenu label="Priority" value={filters.priority} options={priorityOptions} onChange={(priority) => updateFilters({ priority })}><FlagIcon /></ChoiceMenu>
          <ChoiceMenu label="Status" value={filters.status} options={statusOptions} onChange={(status) => updateFilters({ status })}><FunnelIcon /></ChoiceMenu>
          <Button className="task-control" size="sm" onClick={onAdd}><PlusIcon />New task</Button>
        </div>
      </div>
    </header>
  )
}
