import {
  bookmarkHost, bookmarkTags, maxBookmarkDescription, maxBookmarkNotes, maxBookmarkTitle, maxCollectionName,
  normalizeBookmarkUrl, safeBookmarkImage, type Bookmark, type BookmarkWorkspace,
} from "./bookmark-model"

export const maxBookmarkHtmlBytes = 8 * 1024 * 1024
export type ImportedBookmark = Pick<Bookmark, "url" | "title" | "description" | "notes" | "tags" | "faviconDataUrl"> & {
  folder: string | null
  createdAt?: number
  updatedAt?: number
}
export type BookmarkImport = { bookmarks: ImportedBookmark[]; folders: string[]; skipped: number }

function seconds(value: string | null) {
  if (!value || !/^\d{1,13}$/.test(value)) return undefined
  const milliseconds = Number(value) * 1000
  return Number.isSafeInteger(milliseconds) && milliseconds <= 8.64e15 ? milliseconds : undefined
}

export function parseBookmarkHtml(source: string): BookmarkImport {
  if (source.length > maxBookmarkHtmlBytes) throw new Error("This bookmarks file is larger than 8 MB.")
  if (!/<!doctype\s+netscape-bookmark-file-1\s*>/i.test(source)) throw new Error("Choose a Netscape bookmark HTML file exported by your browser.")
  // Template content is inert, including any embedded scripts, images, frame URLs or styles.
  const template = document.createElement("template")
  template.innerHTML = source
  const folders = new Set<string>()
  const bookmarks: ImportedBookmark[] = []
  const listNames = new Map<Element, string | null>()
  const pendingFolders = new Map<Element | null, string>()
  const lastBookmark = new Map<Element | null, ImportedBookmark>()
  const explicitDescription = new WeakSet<ImportedBookmark>()
  let skipped = 0
  for (const node of template.content.querySelectorAll("h3, dl, a[href], dd")) {
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml") continue
    const list = node.parentElement?.closest("dl") ?? null
    if (node.localName === "h3") {
      const name = node.textContent.trim()
      if (name) pendingFolders.set(list, name)
      lastBookmark.delete(list)
    } else if (node.localName === "dl") {
      const name = pendingFolders.get(list)
      const parent = list ? listNames.get(list) : null
      const path = name ? (parent ? `${parent} / ${name}` : name).slice(0, maxCollectionName) : parent ?? null
      if (path) folders.add(path)
      listNames.set(node, path)
      pendingFolders.delete(list)
    } else if (node.localName === "a") {
      pendingFolders.delete(list)
      lastBookmark.delete(list)
      const href = node.getAttribute("href")?.trim() ?? ""
      const url = /^https?:\/\//i.test(href) ? normalizeBookmarkUrl(href) : null
      if (!url) {
        skipped += 1
        continue
      }
      const description = node.getAttribute("description")
      const favicon = node.getAttribute("icon")
      const bookmark: ImportedBookmark = {
        url,
        title: node.textContent.trim().slice(0, maxBookmarkTitle) || bookmarkHost(url),
        description: description?.trim().slice(0, maxBookmarkDescription) ?? "",
        notes: node.getAttribute("data-ordina-notes")?.slice(0, maxBookmarkNotes) ?? "",
        tags: bookmarkTags(node.getAttribute("tags")?.split(",") ?? []),
        faviconDataUrl: safeBookmarkImage(favicon, "faviconDataUrl") ? favicon : null,
        folder: list ? listNames.get(list) ?? null : null,
        createdAt: seconds(node.getAttribute("add_date")),
        updatedAt: seconds(node.getAttribute("last_modified")),
      }
      bookmarks.push(bookmark)
      lastBookmark.set(list, bookmark)
      if (description !== null) explicitDescription.add(bookmark)
    } else {
      const bookmark = lastBookmark.get(list)
      if (!bookmark || explicitDescription.has(bookmark)) continue
      let description = ""
      // Browsers can leave DD unclosed, with later headings or links as children.
      for (const child of node.childNodes) {
        if (child instanceof Element && (child.matches("dt, dl, a, h3") || child.querySelector("dt, dl, a, h3"))) break
        description += child.textContent ?? ""
      }
      bookmark.description = description.trim().slice(0, maxBookmarkDescription)
      lastBookmark.delete(list)
    }
  }
  return { bookmarks, folders: [...folders], skipped }
}

const htmlCharacters: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "\r": "&#13;", "\n": "&#10;" }
const escapeHtml = (text: string) => text.replace(/[&<>"'\r\n]/g, (char) => htmlCharacters[char]!)

function bookmarkHtml(bookmark: Bookmark, indent: string) {
  const tags = bookmark.tags.length ? ` TAGS="${escapeHtml(bookmark.tags.join(","))}"` : ""
  const icon = safeBookmarkImage(bookmark.faviconDataUrl, "faviconDataUrl") ? ` ICON="${bookmark.faviconDataUrl}"` : ""
  const description = bookmark.description ? `\n${indent}<DD>${escapeHtml(bookmark.description)}` : ""
  return `${indent}<DT><A HREF="${escapeHtml(bookmark.url)}" ADD_DATE="${Math.floor(bookmark.createdAt / 1000)}" LAST_MODIFIED="${Math.floor(bookmark.updatedAt / 1000)}" DESCRIPTION="${escapeHtml(bookmark.description)}" DATA-ORDINA-NOTES="${escapeHtml(bookmark.notes)}"${tags}${icon}>${escapeHtml(bookmark.title)}</A>${description}`
}

export function exportBookmarkHtml({ bookmarks, collections }: BookmarkWorkspace) {
  const rows = ["<!DOCTYPE NETSCAPE-Bookmark-file-1>", '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', "<TITLE>Bookmarks</TITLE>", "<H1>Bookmarks</H1>", "<DL><p>"]
  const groups = new Map<string, Bookmark[]>()
  for (const bookmark of bookmarks) {
    if (bookmark.collectionId === null) rows.push(bookmarkHtml(bookmark, "    "))
    else {
      const group = groups.get(bookmark.collectionId)
      if (group) group.push(bookmark)
      else groups.set(bookmark.collectionId, [bookmark])
    }
  }
  for (const collection of collections) {
    rows.push(`    <DT><H3>${escapeHtml(collection.name)}</H3>`, "    <DL><p>")
    for (const bookmark of groups.get(collection.id) ?? []) rows.push(bookmarkHtml(bookmark, "        "))
    rows.push("    </DL><p>")
  }
  return [...rows, "</DL><p>", ""].join("\n")
}
