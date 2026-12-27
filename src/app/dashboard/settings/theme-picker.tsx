import { CheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useResolvedTheme } from "./settings-runtime"
import { useSettingsStore } from "./settings-store"
import { resolvePalette, themePalettes } from "./theme-palettes"

export function ThemePicker() {
  const palette = useSettingsStore(({ settings }) => settings.palette)
  const downloaded = useSettingsStore(({ settings }) => settings.communityThemes)
  const accent = useSettingsStore(({ settings }) => settings.accent)
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const activePalette = resolvePalette(palette, downloaded)
  const palettes = [
    ...themePalettes,
    ...downloaded.map(({ id, label }) => [id, { label, description: "Downloaded from TweakCN" }] as const),
  ]

  return <div className="settings-theme-grid" role="group" aria-label="Color palette">
    {palettes.map(([id, { label, description }]) => (
      <ThemePaletteButton
        key={id}
        id={id}
        label={label}
        description={description}
        accent={id === "default" ? accent : undefined}
        active={id === activePalette}
        onSelect={() => updateSettings({ palette: id })}
      />
    ))}
  </div>
}

export function ThemePaletteButton({ id, label, description, accent, active, disabled, onSelect }: {
  id: string; label: string; description: string; accent?: string; active: boolean; disabled?: boolean; onSelect: () => void
}) {
  const resolvedTheme = useResolvedTheme()
  return <Button type="button" variant="outline"
    className={`settings-theme-preview ${resolvedTheme === "dark" ? "dark" : ""}`}
    data-theme={id} data-workspace-accent={accent} aria-label={label} aria-pressed={active}
    disabled={disabled} onClick={onSelect}
  >
    <span className="settings-theme-sample" aria-hidden="true">
      <span className="bg-primary" />
      <span className="bg-muted-foreground/40" />
      <span className="bg-muted-foreground/25" />
    </span>
    <span className="settings-theme-swatches" aria-hidden="true">
      {["bg-background", "bg-primary", "bg-secondary", "bg-muted", "bg-foreground"].map((color) => <span key={color} className={color} />)}
    </span>
    <span className="settings-theme-label">{label}{active && <CheckIcon aria-hidden="true" className="size-3.5" />}</span>
    {description && <span className="settings-theme-description">{description}</span>}
  </Button>
}
