import { DownloadIcon, PaletteIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { flushWorkspace } from "../stores/workspace-storage"
import type { CatalogEntry } from "./community-theme-catalog"
import { parseCommunityRegistry, type CommunityTheme } from "./community-theme-model"
import { SettingsCard, SettingsNotice, settingsError, type SettingsMessage } from "./settings-controls"
import { useSettingsStore } from "./settings-store"
import { ThemePaletteButton } from "./theme-picker"
import { installCommunityPalettes } from "./theme-palettes"

const pageSize = 12
const swatchNames = ["background", "foreground", "primary", "muted", "secondary"]

export function CommunityThemeGallery() {
  const [open, setOpen] = useState(false)
  const [catalog, setCatalog] = useState<readonly CatalogEntry[] | null>(null)
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<CommunityTheme | null>(null)
  const [loadingPreview, setLoadingPreview] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<SettingsMessage | null>(null)
  const request = useRef<AbortController | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const downloaded = useSettingsStore(({ settings }) => settings.communityThemes)
  const setPreview = useSettingsStore((state) => state.setPreviewPalette)

  useEffect(() => {
    if (!open || catalog) return
    let active = true
    void import("./community-theme-catalog").then(({ communityThemeCatalog }) => {
      if (active) setCatalog(communityThemeCatalog)
    }, () => {
      if (active) setMessage({ kind: "error", text: "Could not load the community catalog. Reopen the gallery to try again." })
    })
    return () => { active = false }
  }, [open, catalog])
  useEffect(() => () => request.current?.abort(), [])

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    const matches = catalog?.filter(([, label, author]) => `${label} ${author}`.toLowerCase().includes(query)) ?? []
    return { total: matches.length, entries: matches.slice(page * pageSize, (page + 1) * pageSize) }
  }, [catalog, search, page])
  useLayoutEffect(() => {
    if (!open) return
    if (scroller.current) scroller.current.scrollTop = 0
    return installCommunityPalettes(visible.entries.map(([slug, label, , light, dark]) => ({
      id: `tweakcn-gallery-${slug}`,
      label,
      light: Object.fromEntries(swatchNames.map((name, index) => [name, light[index]])),
      dark: Object.fromEntries(swatchNames.map((name, index) => [name, dark[index]])),
    })))
  }, [open, visible.entries])

  const installed = downloaded.some(({ id }) => id === selected?.id)
  useLayoutEffect(() => {
    if (!open || !selected) return
    const remove = installed ? undefined : installCommunityPalettes([selected])
    setPreview(selected.id)
    return () => {
      setPreview(null)
      remove?.()
    }
  }, [open, selected, installed, setPreview])

  function changeOpen(next: boolean) {
    if (next) {
      setMessage(null)
    } else {
      request.current?.abort()
      setLoadingPreview(null)
      setSelected(null)
    }
    setOpen(next)
  }

  async function preview([slug, label]: CatalogEntry) {
    request.current?.abort()
    setMessage(null)
    const id = `tweakcn-${slug}`
    const saved = downloaded.find((theme) => theme.id === id)
    if (saved || selected?.id === id) {
      setLoadingPreview(null)
      if (saved) setSelected(saved)
      return
    }
    const controller = new AbortController()
    request.current = controller
    setLoadingPreview(label)
    try {
      const response = await fetch(`https://tweakcn.com/r/themes/${slug}`, {
        credentials: "omit", redirect: "error",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      })
      if (!response.ok) throw new Error("Theme unavailable")
      const theme = parseCommunityRegistry(id, await response.json())
      if (!controller.signal.aborted) setSelected(theme)
    } catch {
      if (!controller.signal.aborted) {
        setMessage({ kind: "error", text: `Could not load ${label} from TweakCN. Select it again to retry.` })
      }
    } finally {
      if (!controller.signal.aborted) setLoadingPreview(null)
    }
  }

  async function apply() {
    if (!selected || loadingPreview || saving) return
    setSaving(true)
    setMessage(null)
    const { settings: { palette, communityThemes }, updateSettings } = useSettingsStore.getState()
    try {
      updateSettings({
        palette: selected.id,
        communityThemes: installed ? communityThemes : [...communityThemes, selected],
      })
      await flushWorkspace()
      changeOpen(false)
      setMessage({ kind: "success", text: `${selected.label} is applied and available offline.` })
    } catch (error) {
      updateSettings({ palette, communityThemes })
      setMessage({ kind: "error", text: settingsError(error) })
    } finally {
      setSaving(false)
    }
  }

  return <SettingsCard title="TweakCN community themes" description="Search community palettes, preview them in your workspace, and save your favorites for offline use.">
    <Dialog open={open} onOpenChange={(next) => { if (!saving) changeOpen(next) }}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <PaletteIcon aria-hidden="true" /> Browse community themes
      </DialogTrigger>
      <DialogContent showBackdrop={false} showCloseButton={false} className="max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>TweakCN community themes</DialogTitle>
          <DialogDescription>Select a palette to preview it across Ordina. Download it to keep it in your theme picker.</DialogDescription>
          <Input className="mt-2" aria-label="Search community themes" placeholder="Search by theme or creator" value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(0) }} />
        </DialogHeader>
        <div ref={scroller} className="overflow-y-auto px-1">
          {!catalog && !message && <p role="status" className="py-2 text-muted-foreground">Loading community themes…</p>}
          {catalog && visible.total === 0 && <p role="status" className="py-2 text-muted-foreground">No community themes match your search.</p>}
          {visible.total > 0 && <div className="settings-theme-grid" role="group" aria-label="Community themes">
            {visible.entries.map((entry) => {
              const [slug, label, author] = entry
              const id = `tweakcn-${slug}`
              const saved = downloaded.some((theme) => theme.id === id)
              return <ThemePaletteButton key={slug} id={saved ? id : `tweakcn-gallery-${slug}`} label={label}
                description={saved ? `${author} · Downloaded` : author} active={selected?.id === id} disabled={saving}
                onSelect={() => { void preview(entry) }} />
            })}
          </div>}
          {open && <SettingsNotice message={message} />}
        </div>
        <DialogFooter className="flex-col gap-3 sm:flex-col">
          {visible.total > 0 && <div className="flex flex-wrap items-center justify-between gap-2">
            <span aria-live="polite" className="text-xs text-muted-foreground">
              {page * pageSize + 1}–{page * pageSize + visible.entries.length} of {visible.total}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button variant="outline" size="sm" disabled={(page + 1) * pageSize >= visible.total} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            <span aria-live="polite" className="me-auto text-xs text-muted-foreground">
              {loadingPreview ? `Loading ${loadingPreview}…` : selected ? `Previewing ${selected.label}` : "Your saved theme changes only when you apply."}
            </span>
            <DialogClose render={<Button variant="outline" disabled={saving} />}>Cancel</DialogClose>
            <Button disabled={!selected || !!loadingPreview || saving} onClick={() => { void apply() }}>
              <DownloadIcon aria-hidden="true" />
              {saving ? "Saving…" : installed ? "Apply theme" : "Download and apply"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {!open && <SettingsNotice message={message} />}
  </SettingsCard>
}
