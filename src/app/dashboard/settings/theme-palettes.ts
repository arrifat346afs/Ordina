const paletteSelector = /^\[data-theme=(["']?)([a-z0-9]+(?:-[a-z0-9]+)*)\1\]$/

function discoverPalettes() {
  const palettes = new Map<string, { label: string; description: string }>()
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
        const label = rule.style.getPropertyValue("--theme-label").trim().replace(/^["']|["']$/g, "")
        const description = rule.style.getPropertyValue("--theme-description").trim().replace(/^["']|["']$/g, "")
        palettes.set(id, { label: label || id.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()), description })
      }
    }
  }
  return palettes
}

// main.tsx loads index.css before importing the workspace.
export const themePalettes = discoverPalettes()

export function resolvePalette(palette: string) {
  return themePalettes.has(palette) ? palette : "default"
}
