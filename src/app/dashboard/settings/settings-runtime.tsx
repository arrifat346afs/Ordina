import { useTheme } from "next-themes"
import { useLayoutEffect } from "react"
import { useSettingsStore } from "./settings-store"
import { installCommunityPalettes, resolvePalette } from "./theme-palettes"
import "./appearance.css"

export function WorkspaceSettingsRuntime() {
  const settings = useSettingsStore((state) => state.settings)
  const previewPalette = useSettingsStore((state) => state.previewPalette)
  const { setTheme } = useTheme()
  const { theme, palette, communityThemes, accent, density, fontSize, reducedMotion } = settings

  useLayoutEffect(() => { setTheme(theme) }, [setTheme, theme])
  useLayoutEffect(() => installCommunityPalettes(communityThemes), [communityThemes])
  useLayoutEffect(() => {
    const root = document.documentElement.dataset
    root.theme = previewPalette ?? resolvePalette(palette, communityThemes)
    return () => { delete root.theme }
  }, [palette, communityThemes, previewPalette])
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
