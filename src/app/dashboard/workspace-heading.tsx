import { MessageSquareIcon, MoonIcon, SearchIcon, SunIcon, type LucideIcon } from "lucide-react"
import type { MouseEvent, ReactNode } from "react"
import { flushSync } from "react-dom"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useWorkspaceChat } from "./assistant/workspace-chat-visibility"
import { useResolvedTheme } from "./settings/settings-runtime"
import { useSettingsStore } from "./settings/settings-store"
import { shortcutLabels } from "./settings/settings-model"
import { useWorkspaceNavigationStore } from "./stores/workspace-navigation-store"

export function WorkspaceHeading({ title, icon: Icon, subtitle, children }: { title: string; icon?: LucideIcon; subtitle?: ReactNode; children?: ReactNode }) {
  const resolvedTheme = useResolvedTheme()
  const reducedMotion = useSettingsStore(({ settings }) => settings.reducedMotion)
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const bindings = useSettingsStore(({ settings }) => settings.shortcuts)
  const shortcut = shortcutLabels(bindings.todaySearch)
  const chatShortcut = shortcutLabels(bindings.aiChat)
  const setCommandPaletteOpen = useWorkspaceNavigationStore((state) => state.setCommandPaletteOpen)
  const { open: chatOpen, setOpen: setChatOpen } = useWorkspaceChat()
  const dark = resolvedTheme === "dark"
  const label = dark ? "Switch to light mode" : "Switch to dark mode"

  function toggleTheme(event: MouseEvent<HTMLButtonElement>) {
    const next = dark ? "light" : "dark"
    if (!document.startViewTransition || reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      updateSettings({ theme: next })
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const x = bounds.left + bounds.width / 2
    const y = bounds.top + bounds.height / 2
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

    // Commit the theme before the browser captures the new view.
    const transition = document.startViewTransition(() => flushSync(() => updateSettings({ theme: next })))
    void transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 550, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" },
      )
    }, () => {
      // A skipped transition still commits the new theme.
    })
  }

  return (
    <div className="workspace-heading">
      <SidebarTrigger className="workspace-nav-trigger" />
      {Icon && <Icon className="workspace-heading-icon" />}
      {subtitle ? <div><h1>{title}</h1><p className="workspace-heading-subtitle">{subtitle}</p></div> : <h1>{title}</h1>}
      <div className="workspace-heading-actions">
        <Button variant="outline" size="icon-sm" className="workspace-command-trigger" aria-label="Open command palette" aria-keyshortcuts={shortcut.aria} title={`Search or go to (${shortcut.visible})`} onClick={() => setCommandPaletteOpen(true)}>
          <SearchIcon /><span>Search or go to…</span><kbd>{shortcut.visible}</kbd>
        </Button>
        {children}
        <Button variant={chatOpen ? "secondary" : "ghost"} size="icon-sm" aria-label="AI chat" aria-controls="workspace-ai-chat" aria-expanded={chatOpen}
          aria-keyshortcuts={chatShortcut.aria} title={`AI chat (${chatShortcut.visible})`} onClick={() => setChatOpen(!chatOpen)}>
          <MessageSquareIcon />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={toggleTheme}>
          {dark ? <SunIcon /> : <MoonIcon />}
        </Button>
      </div>
    </div>
  )
}
