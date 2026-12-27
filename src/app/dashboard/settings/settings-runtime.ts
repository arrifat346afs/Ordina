import { useSyncExternalStore } from "react"
import type { WorkspaceSettings } from "./settings-model"
import { useSettingsStore } from "./settings-store"
import { installCommunityPalettes, resolvePalette } from "./theme-palettes"
import "./appearance.css"

const systemTheme = window.matchMedia("(prefers-color-scheme: dark)")

function resolveTheme(theme: WorkspaceSettings["theme"]): "light" | "dark" {
  return theme === "system" ? (systemTheme.matches ? "dark" : "light") : theme
}

function subscribeSystemTheme(onChange: () => void) {
  systemTheme.addEventListener("change", onChange)
  return () => systemTheme.removeEventListener("change", onChange)
}

const unsubscribeNothing = () => {}
const subscribeExplicitTheme = () => unsubscribeNothing

export function useResolvedTheme(): "light" | "dark" {
  const theme = useSettingsStore(({ settings }) => settings.theme)
  return useSyncExternalStore(theme === "system" ? subscribeSystemTheme : subscribeExplicitTheme, () => resolveTheme(theme))
}

type AppearanceState = { settings: WorkspaceSettings; previewPalette: string | null }

export function startWorkspaceAppearance(): void {
  const root = document.documentElement
  let removeCommunityPalettes: (() => void) | undefined
  let stopWatchingSystem: (() => void) | undefined
  const applyMode = () => root.classList.toggle("dark", resolveTheme(useSettingsStore.getState().settings.theme) === "dark")

  const applyAppearance = ({ settings, previewPalette }: AppearanceState, previous?: AppearanceState) => {
    const before = previous?.settings
    const { theme, palette, communityThemes, accent, density, fontSize, reducedMotion } = settings
    if (communityThemes !== before?.communityThemes) {
      removeCommunityPalettes?.()
      removeCommunityPalettes = installCommunityPalettes(communityThemes)
    }
    if (theme !== before?.theme) {
      stopWatchingSystem?.()
      stopWatchingSystem = theme === "system" ? subscribeSystemTheme(applyMode) : undefined
      applyMode()
    }
    if (palette !== before?.palette || communityThemes !== before?.communityThemes || previewPalette !== previous?.previewPalette) {
      const appliedPalette = previewPalette ?? resolvePalette(palette, communityThemes)
      if (root.dataset.theme !== appliedPalette) root.dataset.theme = appliedPalette
    }
    if (accent !== before?.accent) root.dataset.workspaceAccent = accent
    if (density !== before?.density) root.dataset.workspaceDensity = density
    if (fontSize !== before?.fontSize) root.dataset.workspaceFontSize = fontSize
    if (reducedMotion !== before?.reducedMotion) root.dataset.workspaceReducedMotion = String(reducedMotion)
  }

  applyAppearance(useSettingsStore.getState())
  useSettingsStore.subscribe(applyAppearance)
}
