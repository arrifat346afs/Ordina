import { ArrowUpIcon, CheckIcon, MessageSquareIcon, PlusIcon, XIcon } from "lucide-react"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { requestAIAssistance } from "../settings/settings-ai-client"
import { settingsError } from "../settings/settings-controls"
import { matchesShortcut } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useWorkspaceNavigationStore } from "../stores/workspace-navigation-store"
import { flushWorkspace, isDesktop } from "../stores/workspace-storage"
import { applyAssistantActions } from "./workspace-assistant-actions"
import { maxAssistantRequest, parseAssistantReply, workspaceAssistantPrompt, type AssistantTurn } from "./workspace-assistant-model"
import { useWorkspaceChat } from "./workspace-chat-visibility"

function chatTrigger() {
  return document.querySelector<HTMLButtonElement>('[aria-controls="workspace-ai-chat"]')
}

export function WorkspaceAssistant() {
  const ai = useSettingsStore(({ settings }) => settings.ai)
  const shortcut = useSettingsStore(({ settings }) => settings.shortcuts.aiChat)
  const { open, docked, setOpen } = useWorkspaceChat()
  const [request, setRequest] = useState("")
  const [messages, setMessages] = useState<AssistantTurn[]>([])
  const [pending, setPending] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const unavailable = !isDesktop ? "Open the Ordina desktop app to use local AI chat."
    : !ai.enabled ? "Enable AI features in Settings → AI assistant."
    : ai.provider === "cloud" ? "Choose Ollama or LM Studio in Settings → AI assistant. Workspace chat uses a local model."
    : !ai.model.trim() ? "Choose a local model in Settings → AI assistant."
    : null

  useEffect(() => {
    const transcript = log.current
    if (open && transcript) transcript.scrollTop = transcript.scrollHeight
  }, [open, docked, messages, pending])

  useEffect(() => {
    if (open && docked && document.activeElement === chatTrigger()) composer.current?.focus()
  }, [open, docked])

  useEffect(() => {
    function toggleFromShortcut(event: KeyboardEvent) {
      if (!matchesShortcut(event, shortcut, "workspace-ai-chat")) return
      event.preventDefault()
      if (!open || docked) chatTrigger()?.focus()
      setOpen(!open)
    }

    window.addEventListener("keydown", toggleFromShortcut)
    return () => window.removeEventListener("keydown", toggleFromShortcut)
  }, [docked, open, setOpen, shortcut])

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const prompt = request.trim()
    if (!prompt || unavailable || pending) return
    const { page } = useWorkspaceNavigationStore.getState()
    setPending(true)
    setRequest("")
    setMessages((current) => [...current, { role: "user", text: prompt }])
    try {
      const raw = await requestAIAssistance(ai, workspaceAssistantPrompt(prompt, new Date(), { page, history: messages }), false)
      if (useSettingsStore.getState().settings.ai !== ai) throw new Error("AI settings changed while this request was running. Nothing was added.")
      const { message, actions } = parseAssistantReply(raw)
      const changes = actions.length ? applyAssistantActions(actions) : undefined
      if (changes?.some(({ error }) => !error)) {
        try {
          await flushWorkspace()
        } catch {
          throw new Error("Changes were added in this window, but Ordina could not save them to disk.")
        }
      }
      setMessages((current) => [...current, { role: "assistant", text: message, changes }])
    } catch (error) {
      setMessages((current) => [...current, { role: "assistant", text: settingsError(error), error: true }])
    } finally {
      setPending(false)
    }
  }

  if (!open && docked) return null

  const contents = <>
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <MessageSquareIcon aria-hidden="true" className="size-4 shrink-0" />
      {docked ? <h2 id="workspace-ai-chat-title" className="text-sm font-semibold">AI chat</h2> : <SheetTitle className="text-sm font-semibold">AI chat</SheetTitle>}
      <div className="ml-auto flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="New chat" title="New chat" disabled={pending || (!messages.length && !request)} onClick={() => {
          setMessages([])
          setRequest("")
          composer.current?.focus()
        }}><PlusIcon /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close AI chat" title="Close AI chat" onClick={() => {
          setOpen(false)
          if (docked) chatTrigger()?.focus()
        }}><XIcon /></Button>
      </div>
    </header>
    <div ref={log} role="log" aria-label="Chat messages" tabIndex={0} className="min-h-0 flex-1 overflow-y-auto p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
      {messages.length ? <ol className="flex min-w-0 flex-col gap-4">
        {messages.map((message, index) => <li key={index} className={message.role === "user" ? "max-w-[90%] self-end rounded-lg bg-accent p-2.5 text-accent-foreground" : "min-w-0"}>
          <span className="sr-only">{message.role === "user" ? "You" : "Ordina"}: </span>
          <p className={`whitespace-pre-wrap [overflow-wrap:anywhere]${message.error ? " text-destructive" : ""}`}>{message.text}</p>
          {message.changes?.length ? <ul className="mt-2 grid gap-1 rounded-lg border bg-muted p-2 text-foreground" aria-label="Workspace changes">
            {message.changes.map(({ title, destination, error }, index) => <li key={index} className="flex min-w-0 items-start gap-2 p-1">
              {error ? <XIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" /> : <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <p className="font-medium">{title}</p>
                {error ? <p className="text-xs text-destructive">Not added: {error}</p> : <p className="text-xs text-muted-foreground">Added to {destination}</p>}
              </div>
            </li>)}
          </ul> : null}
        </li>)}
      </ol> : <div className="grid min-h-full content-center justify-items-center gap-3 px-2 text-center">
        <span className="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground"><MessageSquareIcon aria-hidden="true" className="size-5" /></span>
        <p className="font-semibold">What would you like to add?</p>
        <p className="max-w-64 text-muted-foreground">Ask Ordina to add a task, note, calendar event, or bookmark. Pick up the same conversation from any page.</p>
      </div>}
      {pending && <p role="status" className="mt-3 text-sm text-muted-foreground">Waiting for your local model…</p>}
    </div>
    <footer className="shrink-0 border-t p-3">
      {unavailable ? <div className="grid justify-items-start gap-2 text-muted-foreground">
        <p>{unavailable}</p>
        {isDesktop && <Button variant="outline" size="sm" onClick={() => {
          useWorkspaceNavigationStore.getState().navigate("Settings")
          if (!docked) setOpen(false)
        }}>Open Settings</Button>}
      </div> : <form onSubmit={ask} className="grid gap-2">
        <Textarea ref={composer} aria-label="Message Ordina" maxLength={maxAssistantRequest} value={request} onChange={(event) => setRequest(event.currentTarget.value)}
          placeholder="Add a task to follow up tomorrow…" className="max-h-36" onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }} />
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground" title={ai.model.trim()}>Local · {ai.model.trim()}</p>
          <Button type="submit" size="icon-sm" aria-label="Send message" title="Send message" disabled={pending || !request.trim()}><ArrowUpIcon /></Button>
        </div>
      </form>}
    </footer>
  </>

  return docked ? <aside id="workspace-ai-chat" aria-labelledby="workspace-ai-chat-title" className="flex min-h-0 w-[clamp(19rem,23vw,24rem)] shrink-0 flex-col border-l bg-card text-sm text-card-foreground">
    {contents}
  </aside> : <Sheet open={open} onOpenChange={setOpen}>
    <SheetContent id="workspace-ai-chat" className="data-[side=right]:w-full bg-card text-card-foreground" showCloseButton={false}
      initialFocus={(type) => type === "touch" ? true : composer.current ?? true} finalFocus={chatTrigger}>
      <SheetDescription className="sr-only">Chat with the local model to add items to your workspace.</SheetDescription>
      {contents}
    </SheetContent>
  </Sheet>
}
