import { CheckIcon } from "lucide-react"
import { useTheme } from "next-themes"
import { Button } from "@/components/ui/button"
import { useSettingsStore } from "./settings-store"
import { resolvePalette, themePalettes } from "./theme-palettes"

export function ThemePicker() {
  const { resolvedTheme } = useTheme()
  const palette = useSettingsStore(({ settings }) => settings.palette)
  const accent = useSettingsStore(({ settings }) => settings.accent)
  const updateSettings = useSettingsStore((state) => state.updateSettings)
  const activePalette = resolvePalette(palette)

  return <div className="settings-theme-grid" role="group" aria-label="Color palette">
    {[...themePalettes].map(([id, { label, description }]) => (
      <Button
        key={id}
        variant="outline"
        className={`settings-theme-preview ${resolvedTheme === "dark" ? "dark" : ""}`}
        data-theme={id}
        data-workspace-accent={id === "default" ? accent : undefined}
        aria-label={label}
        aria-pressed={id === activePalette}
        onClick={() => updateSettings({ palette: id })}
      >
        <span className="settings-theme-sample" aria-hidden="true">
          <span className="bg-primary" />
          <span className="bg-muted-foreground/40" />
          <span className="bg-muted-foreground/25" />
        </span>
        <span className="settings-theme-swatches" aria-hidden="true">
          {["bg-background", "bg-primary", "bg-secondary", "bg-muted", "bg-foreground"].map((color) => <span key={color} className={color} />)}
        </span>
        <span className="settings-theme-label">{label}{id === activePalette && <CheckIcon aria-hidden="true" className="size-3.5" />}</span>
        {description && <span className="settings-theme-description">{description}</span>}
      </Button>
    ))}
  </div>
}
