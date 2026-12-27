import type { CommunityTheme } from "./community-theme-model"
import { signaturePalette } from "./settings-model"

const paletteSelector = /^\[data-theme=(["']?)([a-z0-9]+(?:-[a-z0-9]+)*)\1\]$/

function discoverPalettes() {
  const palettes = new Map<string, { label: string; description: string }>()
  let themeSheet: CSSStyleSheet | undefined
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      // Browsers block access to rules in cross-origin stylesheets.
      continue
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSStyleRule) || !rule.style.getPropertyValue("--background")) continue
      for (const selector of rule.selectorText.split(",")) {
        const id = paletteSelector.exec(selector.trim())?.[2]
        if (!id || palettes.has(id)) continue
        if (id === "default") themeSheet = sheet
        const label = rule.style.getPropertyValue("--theme-label").trim().replace(/^["']|["']$/g, "")
        const description = rule.style.getPropertyValue("--theme-description").trim().replace(/^["']|["']$/g, "")
        palettes.set(id, { label: label || id.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()), description })
      }
    }
  }
  return { themePalettes: palettes, themeSheet }
}

// main.tsx loads index.css before importing the workspace.
const { themeSheet, themePalettes } = discoverPalettes()
export { themePalettes }

export function resolvePalette(palette: string, downloaded: readonly CommunityTheme[]) {
  return themePalettes.has(palette) || downloaded.some(({ id }) => id === palette) ? palette : signaturePalette
}

export function installCommunityPalettes(themes: readonly CommunityTheme[]) {
  if (!themeSheet) return
  const rules = themes.flatMap(({ id, light, dark }) => {
    const selector = `[data-theme="${CSS.escape(id)}"]`
    return ([[selector, light], [`${selector}.dark`, dark]] as const).map(([scopedSelector, tokens]) => {
      const index = themeSheet.insertRule(`${scopedSelector} {}`, themeSheet.cssRules.length)
      const rule = themeSheet.cssRules[index] as CSSStyleRule
      for (const [name, value] of Object.entries(tokens)) {
        if (name === "radius" || CSS.supports("color", value)) rule.style.setProperty(`--${name}`, value)
      }
      return rule
    })
  })
  return () => {
    const installed = new Set<CSSRule>(rules)
    for (let index = themeSheet.cssRules.length - 1; index >= 0; index--) {
      if (installed.has(themeSheet.cssRules[index])) themeSheet.deleteRule(index)
    }
  }
}
