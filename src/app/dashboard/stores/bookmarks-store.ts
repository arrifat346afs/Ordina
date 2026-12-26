import { invoke, isTauri } from "@tauri-apps/api/core"
import { create } from "zustand"
import type { BookmarkImport } from "../bookmarks/bookmark-html"
import {
  bookmarkCacheLimit, bookmarkCacheSize, bookmarkHost, bookmarkTags, bookmarkUrlKey, maxBookmarkDescription,
  maxBookmarkNotes, maxBookmarkTitle, maxCollectionName, normalizeBookmarkUrl, safeBookmarkImage,
  type Bookmark, type BookmarkCollection, type BookmarkFields, type BookmarkWorkspace,
} from "../bookmarks/bookmark-model"
import { initialWorkspace, saveWorkspace } from "./workspace-storage"

type Result = { id: string; error?: never } | { id?: never; error: string }
type MetadataFeedback = { status: "loading" | "success" | "error"; message: string }
type MetadataReply = { title: string | null; description: string | null; imageDataUrl: string | null; faviconDataUrl: string | null }
const metadataFields = ["title", "description", "imageDataUrl", "faviconDataUrl"] as const
type ImportResult = { added: number; collections: number; duplicates: number; skipped: number; omittedIcons: number }
type BookmarksStore = {
  workspace: BookmarkWorkspace
  metadata: ReadonlyMap<string, MetadataFeedback>
  addBookmark: (fields: BookmarkFields) => Result
  updateBookmark: (id: string, fields: Partial<BookmarkFields>) => Result
  deleteBookmark: (id: string) => void
  saveCollection: (name: string, id?: string) => Result
  deleteCollection: (id: string) => void
  importBookmarks: (input: BookmarkImport) => ImportResult
  fetchMetadata: (id: string) => Promise<void>
}

function preparedBookmark(workspace: BookmarkWorkspace, id: string, fields: BookmarkFields, previous?: Bookmark): Bookmark | string {
  const url = normalizeBookmarkUrl(fields.url)
  if (!url) return "Enter a valid HTTP or HTTPS URL without credentials."
  const key = bookmarkUrlKey(url)
  if (workspace.bookmarks.some((bookmark) => bookmark.id !== id && bookmarkUrlKey(bookmark.url) === key)) return "This URL is already bookmarked."
  if (fields.collectionId !== null && !workspace.collections.some((collection) => collection.id === fields.collectionId)) return "This collection no longer exists."
  if ((fields.imageDataUrl !== null && !safeBookmarkImage(fields.imageDataUrl, "imageDataUrl")) || (fields.faviconDataUrl !== null && !safeBookmarkImage(fields.faviconDataUrl, "faviconDataUrl"))) return "Choose a supported raster image small enough to cache."
  const now = Date.now()
  const bookmark = {
    ...fields,
    id,
    url,
    title: fields.title.trim().slice(0, maxBookmarkTitle) || bookmarkHost(url),
    description: fields.description.trim().slice(0, maxBookmarkDescription),
    notes: fields.notes.slice(0, maxBookmarkNotes),
    tags: bookmarkTags(fields.tags),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  }
  if (bookmarkCacheSize(bookmark) > (previous ? bookmarkCacheSize(previous) : 0)
    && bookmarkCacheSize(bookmark) + workspace.bookmarks.reduce((sum, current) => current.id === id ? sum : sum + bookmarkCacheSize(current), 0) > bookmarkCacheLimit) {
    return "The preview cache is full. Remove a preview or clear the cache in Settings → Privacy."
  }
  return bookmark
}

export const useBookmarksStore = create<BookmarksStore>((set, get) => ({
  workspace: initialWorkspace.bookmarks,
  metadata: new Map(),
  addBookmark: (fields) => {
    const { workspace } = get()
    const id = crypto.randomUUID()
    const bookmark = preparedBookmark(workspace, id, fields)
    if (typeof bookmark === "string") return { error: bookmark }
    set({ workspace: { ...workspace, bookmarks: [...workspace.bookmarks, bookmark] } })
    return { id }
  },
  updateBookmark: (id, fields) => {
    const { workspace, metadata } = get()
    const current = workspace.bookmarks.find((bookmark) => bookmark.id === id)
    if (!current) return { error: "This bookmark no longer exists." }
    if (Object.entries(fields).every(([key, value]) => current[key as keyof BookmarkFields] === value)) return { id }
    const urlChanged = fields.url !== undefined && normalizeBookmarkUrl(fields.url) !== current.url
    const title = urlChanged && fields.title === undefined && current.title === bookmarkHost(current.url) ? "" : current.title
    const next = preparedBookmark(workspace, id, { ...current, title, ...fields }, current)
    if (typeof next === "string") return { error: next }
    const invalidated = urlChanged || metadataFields.some((field) => field in fields && current[field] !== next[field])
    const statuses = new Map(metadata)
    if (invalidated) statuses.delete(id)
    set({ workspace: { ...workspace, bookmarks: workspace.bookmarks.map((bookmark) => bookmark === current ? next : bookmark) }, metadata: invalidated ? statuses : metadata })
    return { id }
  },
  deleteBookmark: (id) => {
    const { workspace, metadata } = get()
    if (!workspace.bookmarks.some((bookmark) => bookmark.id === id)) return
    const statuses = new Map(metadata)
    statuses.delete(id)
    set({ workspace: { ...workspace, bookmarks: workspace.bookmarks.filter((bookmark) => bookmark.id !== id) }, metadata: statuses })
  },
  saveCollection: (value, id) => {
    const { workspace } = get()
    const name = value.trim()
    if (!name || name.length > maxCollectionName) return { error: `Enter a collection name up to ${maxCollectionName} characters.` }
    if (workspace.collections.some((collection) => collection.id !== id && collection.name.toLowerCase() === name.toLowerCase())) return { error: "A collection already uses this name." }
    if (id) {
      const previous = workspace.collections.find((collection) => collection.id === id)
      if (!previous) return { error: "This collection no longer exists." }
      if (previous.name !== name) set({ workspace: { ...workspace, collections: workspace.collections.map((collection) => collection === previous ? { ...previous, name } : collection) } })
      return { id }
    }
    const collection = { id: crypto.randomUUID(), name }
    set({ workspace: { ...workspace, collections: [...workspace.collections, collection] } })
    return { id: collection.id }
  },
  deleteCollection: (id) => {
    const { workspace } = get()
    if (!workspace.collections.some((collection) => collection.id === id)) return
    const updatedAt = Date.now()
    set({ workspace: {
      collections: workspace.collections.filter((collection) => collection.id !== id),
      bookmarks: workspace.bookmarks.map((bookmark) => bookmark.collectionId === id ? { ...bookmark, collectionId: null, updatedAt } : bookmark),
    } })
  },
  importBookmarks: (input) => {
    const { workspace } = get()
    const usedUrls = new Set(workspace.bookmarks.map(({ url }) => bookmarkUrlKey(url)))
    const names = new Map(workspace.collections.map(({ name, id }) => [name.toLowerCase(), id]))
    const collections: BookmarkCollection[] = []
    for (const name of input.folders) {
      const key = name.toLowerCase()
      if (names.has(key)) continue
      const id = crypto.randomUUID()
      names.set(key, id)
      collections.push({ id, name })
    }
    const bookmarks: Bookmark[] = []
    let duplicates = 0
    let omittedIcons = 0
    let cacheSize = workspace.bookmarks.reduce((sum, bookmark) => sum + bookmarkCacheSize(bookmark), 0)
    const now = Date.now()
    for (const { folder, createdAt, updatedAt, ...fields } of input.bookmarks) {
      const key = bookmarkUrlKey(fields.url)
      if (usedUrls.has(key)) {
        duplicates += 1
        continue
      }
      usedUrls.add(key)
      const bookmark: Bookmark = {
        ...fields,
        id: crypto.randomUUID(),
        collectionId: folder ? names.get(folder.toLowerCase()) ?? null : null,
        createdAt: createdAt ?? now,
        updatedAt: updatedAt ?? createdAt ?? now,
        imageDataUrl: null,
      }
      const cost = bookmarkCacheSize(bookmark)
      if (cacheSize + cost > bookmarkCacheLimit) {
        bookmark.faviconDataUrl = null
        omittedIcons += 1
      } else cacheSize += cost
      bookmarks.push(bookmark)
    }
    if (bookmarks.length || collections.length) set({ workspace: {
      bookmarks: bookmarks.length ? [...workspace.bookmarks, ...bookmarks] : workspace.bookmarks,
      collections: collections.length ? [...workspace.collections, ...collections] : workspace.collections,
    } })
    return { added: bookmarks.length, collections: collections.length, duplicates, skipped: input.skipped, omittedIcons }
  },
  fetchMetadata: async (id) => {
    const state = get()
    const bookmark = state.workspace.bookmarks.find((item) => item.id === id)
    if (!bookmark || state.metadata.get(id)?.status === "loading") return
    if (!isTauri()) {
      set({ metadata: new Map(state.metadata).set(id, { status: "error", message: "Link previews are available in the desktop app. Your bookmark was kept." }) })
      return
    }
    const loading: MetadataFeedback = { status: "loading", message: "Fetching link details…" }
    set({ metadata: new Map(state.metadata).set(id, loading) })
    try {
      const reply = await invoke<MetadataReply>("fetch_bookmark_metadata", { url: bookmark.url })
      const { workspace, metadata } = get()
      if (metadata.get(id) !== loading) return
      const current = workspace.bookmarks.find((item) => item.id === id)
      if (!current || current.url !== bookmark.url) return
      const title = typeof reply.title === "string" && current.title === bookmark.title && current.title === bookmarkHost(current.url) ? reply.title.trim().slice(0, maxBookmarkTitle) : ""
      const description = typeof reply.description === "string" && !current.description && !bookmark.description ? reply.description.trim().slice(0, maxBookmarkDescription) : ""
      const fields: Partial<BookmarkFields> = {}
      if (title && title !== current.title) fields.title = title
      if (description) fields.description = description
      let remaining = bookmarkCacheLimit - workspace.bookmarks.reduce((sum, item) => sum + bookmarkCacheSize(item), 0)
      let cacheFull = false
      for (const field of ["imageDataUrl", "faviconDataUrl"] as const) {
        const image = reply[field]
        if (current[field] || bookmark[field] || !safeBookmarkImage(image, field)) continue
        if (image.length <= remaining) {
          fields[field] = image
          remaining -= image.length
        } else cacheFull = true
      }
      const changed = Object.keys(fields).length > 0
      if (changed) get().updateBookmark(id, fields)
      set(({ metadata }) => ({ metadata: new Map(metadata).set(id, {
        status: "success",
        message: cacheFull ? "The preview cache is full. The link was kept." : changed ? "Link details updated." : "No additional link details were found. Your bookmark was kept.",
      }) }))
    } catch (error) {
      if (get().metadata.get(id) !== loading) return
      const reason = typeof error === "string" ? error : "Link details could not be fetched."
      set(({ metadata }) => ({ metadata: new Map(metadata).set(id, { status: "error", message: `${reason} Your bookmark was kept.` }) }))
    }
  },
}))

useBookmarksStore.subscribe(({ workspace }, previous) => {
  if (workspace !== previous.workspace) saveWorkspace({ bookmarks: workspace })
})

export function clearBookmarkPreviews() {
  useBookmarksStore.setState(({ workspace, metadata }) => ({
    workspace: workspace.bookmarks.some((bookmark) => bookmarkCacheSize(bookmark) > 0)
      ? { ...workspace, bookmarks: workspace.bookmarks.map((bookmark) => bookmarkCacheSize(bookmark) > 0 ? { ...bookmark, imageDataUrl: null, faviconDataUrl: null } : bookmark) }
      : workspace,
    metadata: metadata.size ? new Map() : metadata,
  }))
}
