import { useId, useState, type FormEvent } from "react"
import { ImageIcon, LinkIcon, LoaderCircleIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { BookmarkCollectionPicker } from "./bookmark-details"
import {
  bookmarkTags, maxBookmarkDescription, maxBookmarkNotes, maxBookmarkTitle, safeBookmarkImage, type Bookmark,
  type BookmarkCollection, type BookmarkFields, type BookmarkImageField,
} from "./bookmark-model"

async function readLocalImage(file: File, field: BookmarkImageField) {
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image smaller than 5 MB.")
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const header = String.fromCharCode(...bytes)
  if (!header.startsWith("\x89PNG\r\n\x1a\n") && !header.startsWith("\xff\xd8\xff") && !header.startsWith("GIF87a") && !header.startsWith("GIF89a") && !(header.startsWith("RIFF") && header.slice(8) === "WEBP")) {
    throw new Error("Choose a PNG, JPEG, WebP or GIF image.")
  }
  const bitmap = await createImageBitmap(file)
  try {
    const icon = field === "faviconDataUrl"
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    if (!context) throw new Error("This device could not process the image.")
    for (const width of icon ? [48, 40, 32] : [540, 400, 280]) {
      const scale = Math.min(1, width / bitmap.width, (icon ? width : width * 2 / 3) / bitmap.height)
      canvas.width = Math.max(1, Math.floor(bitmap.width * scale))
      canvas.height = Math.max(1, Math.floor(bitmap.height * scale))
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const cached = canvas.toDataURL(icon ? "image/png" : "image/jpeg", 0.7)
      if (safeBookmarkImage(cached, field)) return cached
    }
    throw new Error("The image could not be made small enough to cache.")
  } finally {
    bitmap.close()
  }
}

export function BookmarkEditor({ bookmark, collectionId, collections, autoFetch, onSave, onClose }: {
  bookmark?: Bookmark
  collectionId: string | null
  collections: readonly BookmarkCollection[]
  autoFetch: boolean
  onSave: (fields: BookmarkFields) => string | undefined
  onClose: () => void
}) {
  const fieldId = useId()
  const [fields, setFields] = useState<BookmarkFields>(() => ({
    url: bookmark?.url ?? "",
    title: bookmark?.title ?? "",
    description: bookmark?.description ?? "",
    tags: bookmark?.tags ?? [],
    notes: bookmark?.notes ?? "",
    collectionId: bookmark?.collectionId ?? collectionId,
    imageDataUrl: bookmark?.imageDataUrl ?? null,
    faviconDataUrl: bookmark?.faviconDataUrl ?? null,
  }))
  const [tags, setTags] = useState(fields.tags.join(", "))
  const [error, setError] = useState("")
  const [processing, setProcessing] = useState<BookmarkImageField | null>(null)

  function update<K extends keyof BookmarkFields>(key: K, value: BookmarkFields[K]) {
    setFields((current) => ({ ...current, [key]: value }))
    setError("")
  }

  async function attach(file: File, field: BookmarkImageField) {
    setProcessing(field)
    setError("")
    try {
      update(field, await readLocalImage(file, field))
    } catch (error) {
      setError(error instanceof Error ? error.message : "This image could not be read.")
    } finally {
      setProcessing(null)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (processing) return
    const error = onSave({ ...fields, tags: bookmarkTags(tags.split(",")) })
    if (error) setError(error)
  }

  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent className="bookmark-dialog bookmark-editor-dialog sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{bookmark ? "Edit bookmark" : "Add bookmark"}</DialogTitle>
        <DialogDescription>{bookmark ? "Edit the link and personalize how it appears in your workspace."
          : autoFetch ? "The link is saved first. Ordina then tries to get missing details from the website."
            : "The link is saved locally without contacting the website."}</DialogDescription>
      </DialogHeader>
      <form className="bookmark-edit-form" onSubmit={submit}>
        <div className="bookmark-field">
          <label htmlFor={`${fieldId}-url`}>URL</label>
          <div className="bookmark-url-input"><LinkIcon /><Input id={`${fieldId}-url`} autoFocus placeholder="https://example.com" autoComplete="url" spellCheck={false} maxLength={4096} required value={fields.url} onChange={(event) => update("url", event.target.value)} /></div>
        </div>
        <div className="bookmark-field"><label htmlFor={`${fieldId}-title`}>Title</label><Input id={`${fieldId}-title`} placeholder="Optional" maxLength={maxBookmarkTitle} value={fields.title} onChange={(event) => update("title", event.target.value)} /></div>
        <div className="bookmark-field"><label htmlFor={`${fieldId}-description`}>Description</label><textarea className="bookmark-textarea" id={`${fieldId}-description`} rows={2} maxLength={maxBookmarkDescription} value={fields.description} onChange={(event) => update("description", event.target.value)} /></div>
        <div className="bookmark-editor-columns">
          <div className="bookmark-field"><label htmlFor={`${fieldId}-collection`}>Collection</label><BookmarkCollectionPicker id={`${fieldId}-collection`} value={fields.collectionId} collections={collections} onChange={(id) => update("collectionId", id)} /></div>
          <div className="bookmark-field"><label htmlFor={`${fieldId}-tags`}>Tags</label><Input id={`${fieldId}-tags`} placeholder="Tags separated by commas" maxLength={2000} value={tags} onChange={(event) => setTags(event.target.value)} /></div>
        </div>
        <div className="bookmark-field"><label htmlFor={`${fieldId}-notes`}>Personal notes</label><textarea className="bookmark-textarea" id={`${fieldId}-notes`} placeholder="What do you want to remember?" rows={3} maxLength={maxBookmarkNotes} value={fields.notes} onChange={(event) => update("notes", event.target.value)} /></div>
        <div className="bookmark-editor-columns">
          {([ ["imageDataUrl", "Preview image"], ["faviconDataUrl", "Favicon"] ] as const).map(([field, label]) => <div className="bookmark-field" key={field}>
            <label htmlFor={`${fieldId}-${field}`}>{label}</label>
            <div className="bookmark-attachment" aria-busy={processing === field}>
              {processing === field ? <LoaderCircleIcon className="animate-spin" /> : fields[field] ? <img src={fields[field]} alt="" /> : <ImageIcon />}
              <Input id={`${fieldId}-${field}`} type="file" disabled={processing !== null} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (file) void attach(file, field)
              }} />
              {fields[field] && <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => update(field, null)}><XIcon /></Button>}
            </div>
          </div>)}
        </div>
        {error && <p className="bookmark-feedback" data-error="true" role="alert">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={processing !== null}>{bookmark ? "Save changes" : "Save bookmark"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
