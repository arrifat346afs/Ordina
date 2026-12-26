import { useTheme } from "next-themes"
import { useLayoutEffect } from "react"
import { useSettingsStore } from "./settings-store"
import "./appearance.css"

export function WorkspaceSettingsRuntime() {
  const settings = useSettingsStore((state) => state.settings)
  const { setTheme } = useTheme()
  const { theme, accent, density, fontSize, reducedMotion } = settings

  useLayoutEffect(() => { setTheme(theme) }, [setTheme, theme])
  useLayoutEffect(() => {
    const root = document.documentElement.dataset
    root.workspaceAccent = accent
    root.workspaceDensity = density
    root.workspaceFontSize = fontSize
    root.workspaceReducedMotion = String(reducedMotion)
    return () => {
      delete root.workspaceAccent
      delete root.workspaceDensity
      delete root.workspaceFontSize
      delete root.workspaceReducedMotion
    }
  }, [accent, density, fontSize, reducedMotion])

  return null
}
