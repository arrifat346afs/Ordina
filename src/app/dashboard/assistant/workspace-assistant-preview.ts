const previewLimit = 8000
const jsonMarker = "json"
const escapes: Record<string, string | undefined> = {
  '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t",
}

export function createAssistantReplyPreview(): (delta: string) => string {
  let mode: "start" | "ticks" | "fence" | "marker" | "fenceBody" | "plain" | "object" | "done" = "start"
  let ticks = 0
  let marker = 0
  let depth = 0
  let root: "key" | "colon" | "value" | "after" = "key"
  let messageKey = false
  let string: "key" | "skip" | "message" | undefined
  let key = ""
  let escaped = false
  let hexRemaining = 0
  let hexValue = 0
  let highSurrogate = ""
  let shown = 0

  function display(unit: string): string {
    const code = unit.charCodeAt(0)
    if (code >= 0xd800 && code <= 0xdbff) {
      highSurrogate = unit
      return ""
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      if (!highSurrogate) return ""
      unit = highSurrogate + unit
    }
    highSurrogate = ""
    if (!shown && !unit.trim()) return ""
    if (shown + unit.length > previewLimit) {
      mode = "done"
      return ""
    }
    shown += unit.length
    if (shown === previewLimit) mode = "done"
    return unit
  }

  function readString(unit: string): string {
    if (string === "message") {
      if (hexRemaining) {
        if (!/^[0-9a-f]$/i.test(unit)) {
          mode = "done"
          return ""
        }
        hexValue = hexValue * 16 + Number.parseInt(unit, 16)
        return --hexRemaining === 0 ? display(String.fromCharCode(hexValue)) : ""
      }
      if (escaped) {
        escaped = false
        if (unit === "u") {
          hexRemaining = 4
          hexValue = 0
          return ""
        }
        const decoded = escapes[unit]
        if (decoded !== undefined) return display(decoded)
        mode = "done"
        return ""
      }
      if (unit === "\\") escaped = true
      else if (unit === '"' || unit.charCodeAt(0) < 0x20) mode = "done"
      else return display(unit)
      return ""
    }

    if (!escaped && unit === '"') {
      if (string === "key") {
        try { messageKey = JSON.parse(`"${key}"`) === "message" } catch { messageKey = false }
        key = ""
        root = "colon"
      }
      string = undefined
    } else {
      if (string === "key") key += unit
      escaped = !escaped && unit === "\\"
    }
    return ""
  }

  return (delta) => {
    let output = ""
    // Index by UTF-16 unit so literal and escaped surrogate pairs share the same path.
    for (let i = 0; i < delta.length && mode !== "done"; i++) {
      const unit = delta[i]
      if (mode === "start") {
        if (!unit.trim()) continue
        if (unit === "`") {
          mode = "ticks"
          ticks = 1
          continue
        }
        if (unit === "[") {
          mode = "done"
          break
        }
        if (unit === "{") {
          mode = "object"
          depth = 1
          continue
        }
        mode = "plain"
      } else if (mode === "ticks") {
        if (unit === "`") {
          if (++ticks === 3) mode = "fence"
          continue
        }
        mode = "plain"
        output += display("`".repeat(ticks))
      } else if (mode === "fence") {
        if (unit.toLowerCase() === jsonMarker[0]) {
          mode = "marker"
          marker = 1
          continue
        }
        mode = "fenceBody"
      } else if (mode === "marker") {
        if (unit.toLowerCase() !== jsonMarker[marker++]) {
          mode = "done"
          continue
        }
        if (marker === jsonMarker.length) mode = "fenceBody"
        continue
      }

      if (mode === "plain") {
        output += display(unit)
      } else if (mode === "fenceBody") {
        if (!unit.trim()) continue
        if (unit !== "{") {
          mode = "done"
          continue
        }
        mode = "object"
        depth = 1
      } else if (string) {
        output += readString(unit)
      } else if (depth === 1 && root === "key" && unit === '"') {
        string = "key"
      } else if (depth === 1 && root === "colon" && unit === ":") {
        root = "value"
      } else {
        if (depth === 1 && root === "value" && unit.trim()) {
          root = "after"
          if (messageKey && unit === '"') {
            string = "message"
            continue
          }
        }
        if (unit === '"') string = "skip"
        else if (unit === "{" || unit === "[") depth++
        else if (unit === "}" || unit === "]") {
          if (--depth === 0) mode = "done"
        } else if (unit === "," && depth === 1) root = "key"
      }
    }
    return output
  }
}
