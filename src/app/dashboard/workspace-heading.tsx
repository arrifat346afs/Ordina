import { MoonIcon, SunIcon, type LucideIcon } from "lucide-react"
import { useTheme } from "next-themes"
import type { MouseEvent, ReactNode } from "react"
import { flushSync } from "react-dom"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useSettingsStore } from "./settings/settings-store"

export function WorkspaceHeading({ title, icon: Icon, subtitle, children }: { title: string; icon?: LucideIcon; subtitle?: ReactNode; children?: ReactNode }) {
  const { resolvedTheme } = useTheme()
  const reducedMotion = useSettingsStore(({ settings }) => settings.reducedMotion)
  const updateSettings = useSettingsStore((state) => state.updateSettings)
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
        {children}
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={toggleTheme}>
          {dark ? <SunIcon /> : <MoonIcon />}
        </Button>
      </div>
    </div>
  )
}
