import { useState } from "react"
import { BookmarkIcon, CalendarDaysIcon, ChevronDownIcon, FileTextIcon, FolderIcon, SettingsIcon, SparklesIcon, SquareCheckIcon } from "lucide-react"
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import type { WorkspacePage } from "@/app/dashboard/task-model"
import ordinaMark from "../../src-tauri/icons/32x32.png"

const navigation = [
  { page: "Today", icon: CalendarDaysIcon },
  { page: "Notes", icon: FileTextIcon },
  { page: "Tasks", icon: SquareCheckIcon },
  { page: "Calendar", icon: CalendarDaysIcon },
  { page: "Bookmarks", icon: BookmarkIcon },
  { page: "Settings", icon: SettingsIcon },
] as const

export function AppSidebar({ page, onNavigate }: { page: WorkspacePage; onNavigate: (page: WorkspacePage) => void }) {
  const [workspaceOpen, setWorkspaceOpen] = useState(true)
  const { setOpenMobile } = useSidebar()
  function navigate(next: WorkspacePage) {
    onNavigate(next)
    setOpenMobile(false)
  }

  return (
    <Sidebar className="workspace-sidebar-frame">
      <SidebarHeader className="workspace-sidebar-header">
        <div className="workspace-brand"><img src={ordinaMark} width={24} height={24} alt="" />Ordina</div>
        <button type="button" className="workspace-disclosure" aria-expanded={workspaceOpen} aria-controls="local-workspace-label" onClick={() => setWorkspaceOpen((open) => !open)}>
          Personal Workspace <ChevronDownIcon />
        </button>
        <div id="local-workspace-label" className="workspace-location" hidden={!workspaceOpen}><FolderIcon />Local</div>
      </SidebarHeader>
      <SidebarContent className="workspace-sidebar-nav">
        <nav aria-label="Workspace">
          <SidebarMenu>
            {navigation.map(({ page: item, icon: Icon }) => (
              <SidebarMenuItem key={item}>
                <SidebarMenuButton isActive={page === item} aria-current={page === item ? "page" : undefined} onClick={() => navigate(item)}><Icon /><span>{item}</span></SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </nav>
      </SidebarContent>
      <SidebarFooter className="workspace-sidebar-footer">
        <SidebarMenu><SidebarMenuItem>
          <SidebarMenuButton isActive={page === "Task Assistant"} aria-current={page === "Task Assistant" ? "page" : undefined} onClick={() => navigate("Task Assistant")}><SparklesIcon /><span>Task Assistant</span></SidebarMenuButton>
        </SidebarMenuItem></SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
