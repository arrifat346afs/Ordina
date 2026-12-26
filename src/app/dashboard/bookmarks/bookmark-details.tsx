import { useId, useState, type ChangeEvent, type FormEvent } from "react"
import { BookmarkIcon, EllipsisIcon, ExternalLinkIcon, FolderIcon, GlobeIcon, LoaderCircleIcon, PencilIcon, PlusIcon, RefreshCwIcon, Trash2Icon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useBookmarksStore } from "../stores/bookmarks-store"
import { bookmarkTags, maxBookmarkNotes, type Bookmark, type BookmarkCollection } from "./bookmark-model"

export type BookmarkActions = { open: () => void; edit: () => void; remove: () => void }

export function BookmarkMenu({ actions, title }: { actions: BookmarkActions; title: string }) {
  return <DropdownMenu>
    <DropdownMenuTrigger aria-label={`Actions for ${title}`} render={<Button variant="ghost" size="icon-xs" />}><EllipsisIcon /></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem onClick={actions.open}><ExternalLinkIcon />Open in browser</DropdownMenuItem>
      <DropdownMenuItem onClick={actions.edit}><PencilIcon />Edit bookmark</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onClick={actions.remove}><Trash2Icon />Delete bookmark</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
}

export function BookmarkPreview({ bookmark, lazy = false }: { bookmark: Bookmark; lazy?: boolean }) {
  return <div className="bookmark-preview" aria-hidden="true">
    {bookmark.imageDataUrl ? <img className="bookmark-preview-photo" src={bookmark.imageDataUrl} alt="" draggable={false} loading={lazy ? "lazy" : "eager"} />
      : <span className="bookmark-placeholder-icon">{bookmark.faviconDataUrl ? <img src={bookmark.faviconDataUrl} alt="" draggable={false} /> : <GlobeIcon />}</span>}
  </div>
}

export function BookmarkCollectionPicker({ id, value, collections, onChange }: {
  id?: string; value: string | null; collections: readonly BookmarkCollection[]; onChange: (id: string | null) => void
}) {
  const items = [{ value: "", label: "Unsorted" }, ...collections.map(({ id, name }) => ({ value: id, label: name }))]
  return <Select items={items} value={value ?? ""} onValueChange={(id) => onChange(id || null)}>
    <SelectTrigger id={id} className="w-full"><FolderIcon /><SelectValue /></SelectTrigger>
    <SelectContent><SelectGroup>{items.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
  </Select>
}

export function BookmarkDetails({ bookmark, collections, actions, onClose }: {
  bookmark: Bookmark; collections: readonly BookmarkCollection[]; actions: BookmarkActions; onClose?: () => void
}) {
  const collectionId = useId()
  const notesId = useId()
  const metadata = useBookmarksStore((state) => state.metadata.get(bookmark.id))
  const [tagsInput, setTagsInput] = useState("")
  const [notesDraft, setNotesDraft] = useState<string | null>(null)
  const [error, setError] = useState("")
  const notes = notesDraft ?? bookmark.notes

  function update(fields: Parameters<ReturnType<typeof useBookmarksStore.getState>["updateBookmark"]>[1]) {
    const { error } = useBookmarksStore.getState().updateBookmark(bookmark.id, fields)
    setError(error ?? "")
    return !error
  }

  function addTags(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (update({ tags: bookmarkTags([...bookmark.tags, ...tagsInput.split(",")]) })) setTagsInput("")
  }

  function saveNotes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (update({ notes })) setNotesDraft(null)
  }

  return <div className="bookmark-details-content">
    <BookmarkPreview bookmark={bookmark} />
    <div className="bookmark-detail-heading">
      <h2>{bookmark.title}</h2>
      <BookmarkMenu title={bookmark.title} actions={actions} />
      {onClose && <Button variant="ghost" size="icon-xs" aria-label="Close bookmark details" onClick={onClose}><XIcon /></Button>}
    </div>
    <button type="button" className="bookmark-external" onClick={actions.open} title="Open in browser"><ExternalLinkIcon /><span>{bookmark.url}</span></button>
    {bookmark.description && <details className="bookmark-description">
      <summary>Page description</summary>
      <p>{bookmark.description}</p>
    </details>}
    <div className="bookmark-details-fields">
      <div className="bookmark-field"><label htmlFor={collectionId}>Collection</label><BookmarkCollectionPicker id={collectionId} value={bookmark.collectionId} collections={collections} onChange={(collectionId) => update({ collectionId })} /></div>
      <div className="bookmark-field">
        <h3>Tags</h3>
        {bookmark.tags.length > 0 && <ul className="bookmark-tags" aria-label="Bookmark tags">{bookmark.tags.map((tag) => <li key={tag}><span>{tag}</span><button type="button" aria-label={`Remove tag ${tag}`} onClick={() => update({ tags: bookmark.tags.filter((item) => item !== tag) })}><XIcon /></button></li>)}</ul>}
        <form className="bookmark-tag-form" onSubmit={addTags}>
          <Input aria-label="New bookmark tags" placeholder="Add tags…" maxLength={512} value={tagsInput} onChange={(event) => setTagsInput(event.target.value)} />
          <Button variant="outline" size="icon-sm" type="submit" title="Add tags" aria-label="Add tags" disabled={!tagsInput.trim()}><PlusIcon /></Button>
        </form>
      </div>
      <form className="bookmark-field" onSubmit={saveNotes}>
        <label htmlFor={notesId}>Notes</label>
        <Textarea id={notesId} rows={4} placeholder="Add personal notes…" maxLength={maxBookmarkNotes} value={notes} onChange={({ target }: ChangeEvent<HTMLTextAreaElement>) => setNotesDraft(target.value)} />
        {notes !== bookmark.notes && <Button variant="outline" size="sm" className="justify-self-end" type="submit">Save notes</Button>}
      </form>
      {error && <p className="bookmark-feedback" data-error="true" role="alert">{error}</p>}
    </div>
    <div className="bookmark-detail-actions">
      <Button variant="outline" size="sm" onClick={actions.edit}><PencilIcon />Edit</Button>
      <Button variant="outline" size="sm" onClick={actions.open}><ExternalLinkIcon />Open</Button>
      <Button variant="ghost" size="sm" className="bookmark-fetch" disabled={metadata?.status === "loading"} title="Fetch missing details from the bookmarked site" onClick={() => void useBookmarksStore.getState().fetchMetadata(bookmark.id)}>
        {metadata?.status === "loading" ? <LoaderCircleIcon className="animate-spin" /> : <RefreshCwIcon />}Fetch details
      </Button>
    </div>
    {metadata && <p className="bookmark-feedback" data-error={metadata.status === "error"} role="status">{metadata.message}</p>}
  </div>
}

export function EmptyBookmarkDetails() {
  return <div className="bookmark-empty bookmark-details-empty"><BookmarkIcon /><h2>Bookmark details</h2><p>Select a link to see its preview, edit its collection, or add personal notes.</p></div>
}
