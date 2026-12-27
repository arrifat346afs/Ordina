import { isTauri } from "@tauri-apps/api/core"
import { openUrl } from "@tauri-apps/plugin-opener"
import {
  BookmarkIcon, ChevronRightIcon, DownloadIcon, EllipsisIcon, FolderIcon, FolderPlusIcon, Grid2X2Icon,
  InboxIcon, ListIcon, ListTodoIcon, LoaderCircleIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, UploadIcon,
} from "lucide-react"
import { useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { shortcutLabels } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useBookmarksStore } from "../stores/bookmarks-store"
import { saveLocalExport } from "../stores/workspace-io"
import { useWorkspaceNavigationStore } from "../stores/workspace-navigation-store"
import { ChoiceMenu } from "../task-controls"
import { lanes, type Task } from "../task-model"
import { WorkspaceHeading } from "../workspace-heading"
import { BookmarkDetails, BookmarkMenu, BookmarkPreview, EmptyBookmarkDetails, type BookmarkActions } from "./bookmark-details"
import { BookmarkEditor } from "./bookmark-editor"
import { exportBookmarkHtml, maxBookmarkHtmlBytes, parseBookmarkHtml } from "./bookmark-html"
import { bookmarkHost, compareBookmarks, matchesBookmark, maxCollectionName, type Bookmark, type BookmarkCollection, type BookmarkFields, type BookmarkSort, type BookmarkView } from "./bookmark-model"
import "./bookmarks.css"

type Filter = "all" | "unsorted" | "tasks" | `collection:${string}`
type Overlay =
  | { kind: "add" }
  | { kind: "edit"; bookmark: Bookmark }
  | { kind: "remove"; bookmark: Bookmark }
  | { kind: "collection"; collection?: BookmarkCollection }
  | { kind: "removeCollection"; collection: BookmarkCollection }
const dragType = "application/x-ordina-bookmark"
const dockedWidth = 1024
const sortOptions = [{ value: "updated", label: "Updated" }, { value: "created", label: "Created" }, { value: "title", label: "Title" }] as const
const viewOptions = [{ value: "grid", label: "Grid" }, { value: "list", label: "List" }] as const

function CollectionRow({ icon, name, count, active, onSelect, onDrop, children }: {
  icon: ReactNode; name: string; count: number; active: boolean; onSelect: () => void; onDrop?: (id: string) => void; children?: ReactNode
}) {
  const [dragOver, setDragOver] = useState(false)
  function acceptDrag(event: DragEvent<HTMLDivElement>) {
    if (!onDrop || !event.dataTransfer.types.includes(dragType)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
    setDragOver(true)
  }
  return <div className="bookmark-collection-row" data-drop={dragOver}
    onDragEnter={onDrop ? acceptDrag : undefined} onDragOver={onDrop ? acceptDrag : undefined}
    onDragLeave={onDrop ? (event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragOver(false) } : undefined}
    onDrop={onDrop ? (event) => {
      const id = event.dataTransfer.getData(dragType)
      if (!id) return
      event.preventDefault()
      setDragOver(false)
      onDrop(id)
    } : undefined}>
    <Button className="bookmark-collection-link" variant={active ? "secondary" : "ghost"} size="sm" title={name} aria-pressed={active} onClick={onSelect}>{icon}<span>{name}</span><small>{count}</small></Button>
    {children}
  </div>
}

function BookmarkTile({ bookmark, selected, onSelect, actions }: { bookmark: Bookmark; selected: boolean; onSelect: () => void; actions: BookmarkActions }) {
  const host = bookmarkHost(bookmark.url)
  return <Card size="sm" className="bookmark-tile" data-selected={selected} draggable onDragStart={(event) => {
    event.dataTransfer.setData(dragType, bookmark.id)
    event.dataTransfer.effectAllowed = "move"
  }}>
    <button type="button" className="bookmark-tile-select" aria-pressed={selected} onClick={onSelect}>
      <BookmarkPreview bookmark={bookmark} lazy />
      <span className="bookmark-tile-text"><strong title={bookmark.title}>{bookmark.title}</strong><span className="bookmark-host">{bookmark.faviconDataUrl && <img src={bookmark.faviconDataUrl} alt="" loading="lazy" draggable={false} />}{host}</span></span>
    </button>
    <div className="bookmark-tile-footer">
      <ul aria-label="Tags" className="bookmark-tags">{bookmark.tags.slice(0, 2).map((tag) => <li key={tag}><span title={tag}>{tag}</span></li>)}</ul>
      <BookmarkMenu title={bookmark.title} actions={actions} />
    </div>
  </Card>
}

function BookmarkedTasks({ tasks, onSelect }: { tasks: readonly Task[]; onSelect: (id: string) => void }) {
  return <section className="bookmark-task-section" aria-label="Bookmarked tasks">
    <ul>{tasks.map((task) => <li key={task.id}><Button variant="ghost" onClick={() => onSelect(task.id)} className="bookmark-task-row">
      <BookmarkIcon /><span><strong>{task.title}</strong><small>{task.project} · {lanes.find(({ id }) => id === task.status)?.label}</small></span><ChevronRightIcon />
    </Button></li>)}</ul>
  </section>
}

function CollectionEditor({ collection, onSave, onClose }: { collection?: BookmarkCollection; onSave: (name: string) => string | undefined; onClose: () => void }) {
  const id = useId()
  const [name, setName] = useState(collection?.name ?? "")
  const [error, setError] = useState("")
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(onSave(name) ?? "")
  }
  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="bookmark-dialog">
      <DialogHeader><DialogTitle>{collection ? "Rename collection" : "New collection"}</DialogTitle><DialogDescription>Organize related bookmarks in a collection.</DialogDescription></DialogHeader>
      <form className="bookmark-edit-form" onSubmit={submit}>
        <div className="bookmark-field"><label htmlFor={id}>Name</label><Input id={id} autoFocus maxLength={maxCollectionName} required value={name} onChange={(event) => setName(event.target.value)} /></div>
        {error && <p className="bookmark-feedback" data-error="true" role="alert">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit">{collection ? "Rename" : "Create collection"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}

export function BookmarkPage({ tasks, selectedTaskId, onSelectTask }: {
  tasks: readonly Task[]; selectedTaskId?: string; onSelectTask: (id: string | null) => void
}) {
  const workspace = useBookmarksStore((state) => state.workspace)
  const fetchAutomatically = useSettingsStore((state) => state.settings.fetchBookmarkMetadata)
  const searchBinding = useSettingsStore((state) => state.settings.shortcuts.bookmarkSearch)
  const searchShortcut = shortcutLabels(searchBinding)
  const [filter, setFilter] = useState<Filter>("all")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<BookmarkSort>("updated")
  const [view, setView] = useState<BookmarkView>("grid")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [fileAction, setFileAction] = useState<"import" | "export" | null>(null)
  const [docked, setDocked] = useState(false)
  const showInspector = docked && filter !== "tasks" && !selectedTaskId
  const frame = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const searchRequested = useWorkspaceNavigationStore((state) => state.searchPage === "Bookmarks")
  const fileInput = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    const container = frame.current
    if (!container) return
    setDocked(container.clientWidth >= dockedWidth)
    const observer = new ResizeObserver(([entry]) => setDocked(entry!.contentRect.width >= dockedWidth))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (!searchRequested) return
    search.current?.focus()
    useWorkspaceNavigationStore.getState().clearPageSearch()
  }, [searchRequested])

  const counts = useMemo(() => {
    const byId = new Map<string | null, number>()
    for (const { collectionId } of workspace.bookmarks) byId.set(collectionId, (byId.get(collectionId) ?? 0) + 1)
    return byId
  }, [workspace.bookmarks])
  const collection = filter.startsWith("collection:") ? workspace.collections.find(({ id }) => `collection:${id}` === filter) : undefined
  const term = query.trim().toLowerCase()
  const bookmarkedTasks = useMemo(() => tasks.filter((task) => task.bookmarked), [tasks])
  const visibleTasks = useMemo(() => {
    if (filter !== "tasks") return []
    const visible = term ? bookmarkedTasks.filter((task) => [task.title, task.description, task.project, task.notes, ...task.checklist.map(({ label }) => label)].some((value) => value.toLowerCase().includes(term))) : bookmarkedTasks
    return sort === "title" ? [...visible].sort((a, b) => a.title.localeCompare(b.title)) : visible
  }, [bookmarkedTasks, filter, sort, term])
  const visibleBookmarks = useMemo(() => filter === "tasks" ? [] : workspace.bookmarks
    .filter((bookmark) => (filter === "all" || bookmark.collectionId === (collection?.id ?? null)) && matchesBookmark(bookmark, term))
    .sort((a, b) => compareBookmarks(sort, a, b)), [workspace.bookmarks, collection?.id, filter, sort, term])
  const selected = workspace.bookmarks.find(({ id }) => id === selectedId)
  const filterName = collection?.name ?? (filter === "unsorted" ? "Unsorted" : filter === "tasks" ? "Bookmarked tasks" : "All bookmarks")

  function navigate(next: Filter) {
    setFilter(next)
    setSelectedId(null)
    if (selectedTaskId) onSelectTask(null)
  }

  async function openBookmark(bookmark: Bookmark) {
    try {
      if (isTauri()) await openUrl(bookmark.url)
      else window.open(bookmark.url, "_blank", "noopener,noreferrer")
    } catch {
      toast.error("The bookmarked address could not be opened in your browser.", { richColors: true })
    }
  }

  function actions(bookmark: Bookmark): BookmarkActions {
    return { open: () => void openBookmark(bookmark), edit: () => setOverlay({ kind: "edit", bookmark }), remove: () => setOverlay({ kind: "remove", bookmark }) }
  }

  function saveBookmark(fields: BookmarkFields, original?: Bookmark) {
    const store = useBookmarksStore.getState()
    // Keep metadata that arrived after the editor opened unless that field was edited.
    const result = original
      ? store.updateBookmark(original.id, Object.fromEntries(Object.entries(fields).filter(([field, value]) => original[field as keyof BookmarkFields] !== value)))
      : store.addBookmark(fields)
    if (result.error !== undefined) return result.error
    const saved = useBookmarksStore.getState().workspace.bookmarks.find(({ id }) => id === result.id)!
    if (filter === "tasks" || (filter !== "all" && saved.collectionId !== (collection?.id ?? null))) setFilter(saved.collectionId ? `collection:${saved.collectionId}` : "unsorted")
    if (!matchesBookmark(saved, term)) setQuery("")
    if (selectedTaskId) onSelectTask(null)
    setSelectedId(saved.id)
    setOverlay(null)
    toast.success(original ? "Bookmark updated." : "Bookmark saved locally.")
    if (fetchAutomatically && original?.url !== saved.url) void store.fetchMetadata(saved.id)
  }

  function moveBookmark(id: string, collectionId: string | null) {
    const { error } = useBookmarksStore.getState().updateBookmark(id, { collectionId })
    if (error) toast.error(error, { richColors: true })
    else {
      if (selectedId === id && filter !== "all" && collectionId !== (collection?.id ?? null)) setSelectedId(null)
      toast.success(`Bookmark moved to ${workspace.collections.find(({ id }) => id === collectionId)?.name ?? "Unsorted"}.`)
    }
  }

  async function importHtml(file: File) {
    setFileAction("import")
    try {
      if (file.size > maxBookmarkHtmlBytes) throw new Error("This bookmarks file is larger than 8 MB.")
      const result = useBookmarksStore.getState().importBookmarks(parseBookmarkHtml(await file.text()))
      const message = [`${result.added} bookmark${result.added === 1 ? "" : "s"} imported`]
      if (result.collections) message.push(`${result.collections} collection${result.collections === 1 ? "" : "s"} added`)
      if (result.duplicates) message.push(`${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"} skipped`)
      if (result.skipped) message.push(`${result.skipped} unsupported link${result.skipped === 1 ? "" : "s"} skipped`)
      if (result.omittedIcons) message.push(`${result.omittedIcons} favicon${result.omittedIcons === 1 ? "" : "s"} skipped because the preview cache is full`)
      toast.success(`${message.join(" · ")}.`)
      if (result.added) { navigate("all"); setQuery("") }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "This bookmarks file could not be imported.", { richColors: true })
    } finally {
      setFileAction(null)
    }
  }

  async function exportHtml() {
    setFileAction("export")
    try {
      if (await saveLocalExport(exportBookmarkHtml(workspace), "bookmarks")) toast.success("Bookmark HTML export created.")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The bookmarks file could not be exported.", { richColors: true })
    } finally {
      setFileAction(null)
    }
  }

  function confirmRemove() {
    const store = useBookmarksStore.getState()
    if (overlay?.kind === "remove") {
      store.deleteBookmark(overlay.bookmark.id)
      if (selectedId === overlay.bookmark.id) setSelectedId(null)
      toast.success("Bookmark deleted.")
    } else if (overlay?.kind === "removeCollection") {
      store.deleteCollection(overlay.collection.id)
      if (filter === `collection:${overlay.collection.id}`) navigate("unsorted")
      toast.success("Collection deleted. Its bookmarks are now in Unsorted.")
    }
    setOverlay(null)
  }

  return <div className="bookmarks-page" ref={frame}>
    <header className="workspace-toolbar bookmark-toolbar">
      <WorkspaceHeading title="Bookmarks" icon={BookmarkIcon} subtitle={`${workspace.bookmarks.length} bookmark${workspace.bookmarks.length === 1 ? "" : "s"} · Local workspace`}>
        <div className="bookmark-search"><SearchIcon /><Input ref={search} type="search" aria-label="Search bookmarks" aria-keyshortcuts={searchShortcut.aria} placeholder="Search bookmarks…" value={query} onChange={(event) => setQuery(event.target.value)} /><kbd>{searchShortcut.visible}</kbd></div>
        <Button size="sm" title="Add bookmark" aria-label="Add bookmark" onClick={() => setOverlay({ kind: "add" })}><PlusIcon /><span>Add bookmark</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Bookmark import and export" title="Bookmark import and export" disabled={fileAction !== null} render={<Button variant="outline" size="icon-sm" />}>
            {fileAction ? <LoaderCircleIcon className="animate-spin" /> : <EllipsisIcon />}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => fileInput.current?.click()}><UploadIcon />Import browser bookmarks</DropdownMenuItem>
            <DropdownMenuItem onClick={() => void exportHtml()}><DownloadIcon />Export bookmarks to HTML</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <input type="file" hidden ref={fileInput} accept=".html,.htm,text/html" onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void importHtml(file)
        }} />
      </WorkspaceHeading>
    </header>
    <div className="workspace-content bookmarks-content">
      <div className="bookmark-layout" data-inspector={showInspector}>
        <Card className="bookmark-panel bookmark-collections" role="complementary" aria-label="Bookmark collections">
          <div className="bookmark-panel-heading"><h2>Collections</h2><Button size="icon-sm" variant="ghost" aria-label="New collection" title="New collection" onClick={() => setOverlay({ kind: "collection" })}><FolderPlusIcon /></Button></div>
          <nav aria-label="Collections" className="bookmark-collection-list">
            <CollectionRow icon={<BookmarkIcon />} name="All bookmarks" count={workspace.bookmarks.length} active={filter === "all"} onSelect={() => navigate("all")} />
            <CollectionRow icon={<InboxIcon />} name="Unsorted" count={counts.get(null) ?? 0} active={filter === "unsorted"} onSelect={() => navigate("unsorted")} onDrop={(id) => moveBookmark(id, null)} />
            {workspace.collections.map((item) => <CollectionRow key={item.id} icon={<FolderIcon />} name={item.name} count={counts.get(item.id) ?? 0} active={filter === `collection:${item.id}`} onSelect={() => navigate(`collection:${item.id}`)} onDrop={(id) => moveBookmark(id, item.id)}>
              <DropdownMenu>
                <DropdownMenuTrigger aria-label={`Manage ${item.name}`} render={<Button variant="ghost" size="icon-xs" />}><EllipsisIcon /></DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setOverlay({ kind: "collection", collection: item })}><PencilIcon />Rename collection</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => setOverlay({ kind: "removeCollection", collection: item })}><Trash2Icon />Delete collection</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </CollectionRow>)}
            <CollectionRow icon={<ListTodoIcon />} name="Bookmarked tasks" count={bookmarkedTasks.length} active={filter === "tasks"} onSelect={() => navigate("tasks")} />
          </nav>
        </Card>
        <Card className="bookmark-panel bookmark-results" role="region" aria-label={filterName}>
          <div className="bookmark-panel-heading"><h2>{filterName}</h2>
            {filter !== "tasks" && <div className="bookmark-result-controls">
              <ChoiceMenu label="Sort by" value={sort} options={sortOptions} onChange={setSort}><span className="bookmark-control-prefix">Sort:</span></ChoiceMenu>
              <ChoiceMenu label="View" value={view} options={viewOptions} onChange={setView}>{view === "grid" ? <Grid2X2Icon /> : <ListIcon />}<span className="bookmark-control-prefix">View:</span></ChoiceMenu>
            </div>}
          </div>
          {visibleBookmarks.length > 0 && <div className="bookmark-tiles" data-view={view}>
            {visibleBookmarks.map((bookmark) => <BookmarkTile key={bookmark.id} bookmark={bookmark} selected={selectedId === bookmark.id} onSelect={() => setSelectedId(bookmark.id)} actions={actions(bookmark)} />)}
          </div>}
          {visibleTasks.length > 0 && <BookmarkedTasks tasks={visibleTasks} onSelect={onSelectTask} />}
          {!visibleBookmarks.length && !visibleTasks.length && <div className="bookmark-empty">
            {term ? <SearchIcon /> : filter === "tasks" ? <ListTodoIcon /> : <BookmarkIcon />}
            <h3>{term ? "No matches" : filter === "tasks" ? "No bookmarked tasks" : "No bookmarks yet"}</h3>
            <p>{term ? "Try another title, tag, address, or note." : filter === "tasks" ? "Bookmark a task from its details menu to find it here." : "Save a link or import bookmarks from your browser."}</p>
            {!term && filter !== "tasks" && <Button size="sm" variant="outline" onClick={() => setOverlay({ kind: "add" })}><PlusIcon />Add bookmark</Button>}
          </div>}
        </Card>
        {showInspector && <Card className="bookmark-panel bookmark-details" role="complementary" aria-label="Bookmark details">
          {selected ? <BookmarkDetails key={selected.id} bookmark={selected} collections={workspace.collections} actions={actions(selected)} onClose={() => setSelectedId(null)} /> : <EmptyBookmarkDetails />}
        </Card>}
      </div>
    </div>
    {!showInspector && !selectedTaskId && selected && !overlay && <Sheet open onOpenChange={(open) => { if (!open) setSelectedId(null) }}>
      <SheetContent className="bookmark-sheet" showCloseButton={false}>
        <SheetHeader className="sr-only"><SheetTitle>Bookmark details</SheetTitle><SheetDescription>Manage this bookmark and its preview.</SheetDescription></SheetHeader>
        <BookmarkDetails key={selected.id} bookmark={selected} collections={workspace.collections} actions={actions(selected)} onClose={() => setSelectedId(null)} />
      </SheetContent>
    </Sheet>}
    {(overlay?.kind === "add" || overlay?.kind === "edit") && <BookmarkEditor bookmark={overlay.kind === "edit" ? overlay.bookmark : undefined} collectionId={collection?.id ?? null} collections={workspace.collections} autoFetch={fetchAutomatically} onSave={(fields) => saveBookmark(fields, overlay.kind === "edit" ? overlay.bookmark : undefined)} onClose={() => setOverlay(null)} />}
    {overlay?.kind === "collection" && <CollectionEditor collection={overlay.collection} onSave={(name) => {
      const original = overlay.collection
      const result = useBookmarksStore.getState().saveCollection(name, original?.id)
      if (result.error !== undefined) return result.error
      if (!original) navigate(`collection:${result.id}`)
      toast.success(original ? "Collection renamed." : "Collection created.")
      setOverlay(null)
    }} onClose={() => setOverlay(null)} />}
    {(overlay?.kind === "remove" || overlay?.kind === "removeCollection") && <Dialog open onOpenChange={(open) => { if (!open) setOverlay(null) }}>
      <DialogContent className="bookmark-dialog">
        <DialogHeader><DialogTitle>{overlay.kind === "remove" ? "Delete bookmark?" : "Delete collection?"}</DialogTitle>
          <DialogDescription>{overlay.kind === "remove" ? `“${overlay.bookmark.title}” will be removed from this workspace.` : `“${overlay.collection.name}” will be removed. Its bookmarks will stay in Unsorted.`}</DialogDescription>
        </DialogHeader>
        <DialogFooter><Button variant="outline" autoFocus onClick={() => setOverlay(null)}>Cancel</Button><Button variant="destructive" onClick={confirmRemove}>Delete</Button></DialogFooter>
      </DialogContent>
    </Dialog>}
  </div>
}
