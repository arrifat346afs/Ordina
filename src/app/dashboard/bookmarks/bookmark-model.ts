import { z } from "zod"

export type BookmarkCollection = z.infer<typeof collectionSchema>
export type Bookmark = z.infer<typeof bookmarkSchema>
export type BookmarkWorkspace = z.infer<typeof workspaceSchema>
export type BookmarkSort = "updated" | "created" | "title"
export type BookmarkView = "grid" | "list"
export type BookmarkFields = Pick<Bookmark, "url" | "title" | "description" | "tags" | "notes" | "collectionId" | "imageDataUrl" | "faviconDataUrl">
export type BookmarkImageField = "imageDataUrl" | "faviconDataUrl"

export const emptyBookmarks: BookmarkWorkspace = { bookmarks: [], collections: [] }
export const bookmarkImageLimits: Record<BookmarkImageField, number> = { imageDataUrl: 64 * 1024, faviconDataUrl: 12 * 1024 }
export const bookmarkCacheLimit = 2560 * 1024
const maxUrlLength = 4096
export const maxBookmarkTitle = 300
export const maxBookmarkDescription = 2000
export const maxBookmarkNotes = 16000
export const maxCollectionName = 120

export function normalizeBookmarkUrl(value: string) {
  const input = value.trim()
  if (!input || input.length > maxUrlLength || /[\s\p{Cc}\\]/u.test(input)) return null
  const hasProtocol = /^https?:\/\//i.test(input)
  if (!hasProtocol && /^[a-z][a-z0-9+.-]*:/i.test(input) && !/^(?:localhost|[^:/?#]+\.[^:/?#]+):\d+(?:[/?#]|$)/i.test(input)) return null
  const address = hasProtocol ? input : `https://${input.replace(/^\/\//, "")}`
  const authority = address.slice(address.indexOf("://") + 3).split(/[/?#]/, 1)[0]
  if (!authority || authority.includes("@")) return null
  try {
    const url = new URL(address)
    if (!url.hostname || url.username || url.password || !["http:", "https:"].includes(url.protocol)) return null
    if (!url.hostname.startsWith("[") && url.hostname.endsWith(".")) url.hostname = url.hostname.slice(0, -1)
    return url.href.length <= maxUrlLength ? url.href : null
  } catch {
    return null
  }
}

export function bookmarkUrlKey(url: string) {
  return url.split("#", 1)[0]!
}

export function bookmarkHost(url: string) {
  return new URL(url).hostname.replace(/^www\./, "")
}

export function bookmarkTags(values: readonly string[]) {
  const tags = new Map<string, string>()
  for (const value of values) {
    const tag = value.trim().slice(0, 60)
    if (tag) {
      const key = tag.toLowerCase()
      if (!tags.has(key)) tags.set(key, tag)
      if (tags.size === 32) break
    }
  }
  return [...tags.values()]
}

export function matchesBookmark(bookmark: Bookmark, query: string) {
  if (!query) return true
  return [bookmark.title, bookmark.description, bookmark.url, bookmark.notes, ...bookmark.tags].some((text) => text.toLowerCase().includes(query))
}

const titleOrder = new Intl.Collator(undefined, { sensitivity: "base", numeric: true })

export function compareBookmarks(sort: BookmarkSort, a: Bookmark, b: Bookmark) {
  if (sort === "title") return titleOrder.compare(a.title, b.title) || b.updatedAt - a.updatedAt
  return (sort === "updated" ? b.updatedAt - a.updatedAt : b.createdAt - a.createdAt) || titleOrder.compare(a.title, b.title)
}

export function safeBookmarkImage(value: unknown, field: BookmarkImageField): value is string {
  if (typeof value !== "string" || value.length > bookmarkImageLimits[field]) return false
  const match = /^data:image\/(jpeg|png|webp);base64,([a-z\d+/]+={0,2})$/i.exec(value)
  if (!match || match[2]!.length % 4 !== 0) return false
  const prefix = match[2]!
  if (match[1] === "jpeg") return prefix.startsWith("/9j/")
  if (match[1] === "png") return prefix.startsWith("iVBORw0KGgo")
  return prefix.startsWith("UklGR") && atob(prefix.slice(0, 16)).slice(8) === "WEBP"
}

export function bookmarkCacheSize(bookmark: Bookmark) {
  return (bookmark.imageDataUrl?.length ?? 0) + (bookmark.faviconDataUrl?.length ?? 0)
}

const timestampSchema = z.number().int().nonnegative().max(8.64e15)
const idSchema = z.string().min(1).max(120)
const collectionSchema = z.object({ id: idSchema, name: z.string().max(maxCollectionName).refine((name) => Boolean(name.trim())) })
const bookmarkSchema = z.object({
  id: idSchema,
  url: z.string().refine((url) => normalizeBookmarkUrl(url) === url),
  title: z.string().max(maxBookmarkTitle).refine((title) => Boolean(title.trim())),
  description: z.string().max(maxBookmarkDescription),
  tags: z.array(z.string().max(60).refine((tag) => Boolean(tag.trim()))).max(32),
  notes: z.string().max(maxBookmarkNotes),
  collectionId: idSchema.nullable(),
  imageDataUrl: z.string().refine((image) => safeBookmarkImage(image, "imageDataUrl")).nullable(),
  faviconDataUrl: z.string().refine((image) => safeBookmarkImage(image, "faviconDataUrl")).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
})
const workspaceSchema = z.object({ bookmarks: z.array(bookmarkSchema), collections: z.array(collectionSchema) })

export function isBookmarkWorkspace(value: unknown): value is BookmarkWorkspace {
  const parsed = workspaceSchema.safeParse(value)
  if (!parsed.success) return false
  const collections = new Set<string>()
  const names = new Set<string>()
  for (const { id, name } of parsed.data.collections) {
    const key = name.toLowerCase()
    if (collections.has(id) || names.has(key)) return false
    collections.add(id)
    names.add(key)
  }
  const bookmarks = new Set<string>()
  const urls = new Set<string>()
  let cacheSize = 0
  for (const bookmark of parsed.data.bookmarks) {
    const key = bookmarkUrlKey(bookmark.url)
    if (bookmarks.has(bookmark.id) || urls.has(key) || (bookmark.collectionId !== null && !collections.has(bookmark.collectionId))) return false
    bookmarks.add(bookmark.id)
    urls.add(key)
    cacheSize += bookmarkCacheSize(bookmark)
    if (cacheSize > bookmarkCacheLimit) return false
  }
  return true
}
