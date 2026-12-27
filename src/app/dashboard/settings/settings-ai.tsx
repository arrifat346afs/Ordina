import { KeyRoundIcon, LoaderCircleIcon, PlugIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { isDesktop } from "../stores/workspace-io"
import { useWorkspaceNavigationStore } from "../stores/workspace-navigation-store"
import { clearAIKey, hasAIKey, listAIModels, providerConnection, saveAIKey } from "./settings-ai-client"
import { SettingsCard, SettingsConfirmation, SettingsNotice, SettingsRow, SettingsSelect, SettingsToggle, settingsError, type SettingsMessage } from "./settings-controls"
import { providerEndpoints, type AISettings } from "./settings-model"
import { useSettingsStore } from "./settings-store"
import { ChatGPTSettings } from "./settings-chatgpt"

const providers = [
  { value: "ollama", label: "Ollama (local)" },
  { value: "lmstudio", label: "LM Studio (local)" },
  { value: "chatgpt", label: "ChatGPT plan" },
  { value: "cloud", label: "OpenAI-compatible (cloud)" },
] as const

export function AISettingsPanel() {
  const ai = useSettingsStore(({ settings }) => settings.ai)
  const update = useSettingsStore((state) => state.updateSettings)
  const setChatOpen = useWorkspaceNavigationStore((state) => state.setChatOpen)

  function patchAI(patch: Partial<AISettings>) {
    update({ ai: { ...useSettingsStore.getState().settings.ai, ...patch } })
  }

  return <>
    <SettingsCard title="AI assistance" description="Use AI in Notes, or ask workspace chat to add tasks, notes, calendar events, and bookmarks.">
      <SettingsToggle label="Enable AI features" description="Nothing is sent unless you request assistance. You can keep working without AI." checked={ai.enabled} onChange={(enabled) => patchAI({ enabled })} disabled={!isDesktop} />
      {!isDesktop && <p className="settings-caption">Provider connections and secure credentials are available in the desktop app.</p>}
      {isDesktop && <div className="settings-actions"><Button variant="outline" size="sm" onClick={() => setChatOpen(true)}>Open AI chat</Button></div>}
    </SettingsCard>
    <SettingsCard title="Provider" description="Use a local model, your ChatGPT plan, or an OpenAI-compatible API.">
      <SettingsSelect label="Provider" value={ai.provider} items={providers} disabled={!isDesktop} onChange={(provider) => {
        if (ai.provider !== provider) patchAI({ provider, endpoint: providerEndpoints[provider], model: "" })
      }} />
      {ai.provider === "chatgpt" ? <ChatGPTSettings ai={ai} onChange={(patch) => {
        if (useSettingsStore.getState().settings.ai.provider === "chatgpt") patchAI(patch)
      }} /> : <>
        <EndpointForm key={JSON.stringify([ai.provider, ai.endpoint])} ai={ai} onSave={(endpoint) => patchAI({ endpoint, model: "" })} />
        {ai.provider === "cloud" && <p className="settings-notice">The cloud provider receives your note title and content only after you explicitly approve each request. Its own privacy policy governs that data.</p>}
        <ProviderTools key={JSON.stringify([ai.provider, ai.endpoint])} ai={ai} onModel={(model) => patchAI({ model })} />
      </>}
    </SettingsCard>
  </>
}

function EndpointForm({ ai, onSave }: { ai: AISettings; onSave: (endpoint: string) => void }) {
  const [endpoint, setEndpoint] = useState(ai.endpoint)
  const [error, setError] = useState<string | null>(null)
  const dirty = endpoint.trim() !== ai.endpoint

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!dirty) return
    try { onSave(providerConnection({ provider: ai.provider, endpoint }).endpoint) }
    catch (error) { setError(settingsError(error)) }
  }

  return <form onSubmit={submit}>
    <SettingsRow label="Endpoint" description={ai.provider === "cloud" ? "Enter the full HTTPS base URL, including any path such as /v1." : "Enter the local server’s loopback address."}>{(id, details) => <div className="settings-inline-fields">
      <Input type="url" value={endpoint} aria-labelledby={id} aria-describedby={details} placeholder={providerEndpoints[ai.provider]} onChange={(event) => { setEndpoint(event.currentTarget.value); setError(null) }} required disabled={!isDesktop} />
      <Button type="submit" variant="outline" disabled={!isDesktop || !dirty}>Save endpoint</Button>
    </div>}</SettingsRow>
    <SettingsNotice message={error ? { kind: "error", text: error } : null} />
  </form>
}

function ProviderTools({ ai, onModel }: { ai: AISettings; onModel: (model: string) => void }) {
  const [key, setKey] = useState("")
  const [keySaved, setKeySaved] = useState<boolean | null>(null)
  const [models, setModels] = useState<string[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<SettingsMessage | null>(null)
  const [confirmKey, setConfirmKey] = useState(false)

  const { provider, endpoint } = ai
  useEffect(() => {
    if (!isDesktop || provider !== "cloud") return
    let active = true
    void (async () => {
      try {
        const value = await hasAIKey({ provider, endpoint })
        if (active) setKeySaved(value)
      } catch (error) {
        if (active) setMessage({ kind: "error", text: settingsError(error) })
      }
    })()
    return () => { active = false }
  }, [provider, endpoint])

  async function run(label: string, operation: () => Promise<string>) {
    setMessage(null)
    setBusy(label)
    try { setMessage({ kind: "success", text: await operation() }) }
    catch (error) { setMessage({ kind: "error", text: settingsError(error) }) }
    finally { setBusy(null) }
  }

  function storeKey(event: FormEvent) {
    event.preventDefault()
    const value = key.trim()
    if (!value) return
    setKey("")
    void run("Saving API key…", async () => {
      await saveAIKey(ai, value)
      setKeySaved(true)
      return "API key saved to the system credential store."
    })
  }

  return <>
    <SettingsRow label="Model" description="Enter a model ID, or test the connection to list available models.">{(id, details) => (
      <Input value={ai.model} placeholder={provider === "ollama" ? "Installed Ollama model" : "Model ID"} aria-labelledby={id} aria-describedby={details} onChange={(event) => onModel(event.currentTarget.value)} disabled={!isDesktop} />
    )}</SettingsRow>
    {models && models.length > 0 && <SettingsSelect label="Available models" value={models.includes(ai.model) ? ai.model : ""} items={[{ value: "", label: "Select a model" }, ...models.map((value) => ({ value, label: value }))]} onChange={onModel} />}
    {provider === "cloud" && <form onSubmit={storeKey}>
      <SettingsRow label="API key" description={keySaved ? "A key is saved for this endpoint in your system credential store." : "Keys are saved in your system credential store, never in workspace files or backups."}>{(id, details) => <div className="settings-inline-fields">
        <Input type="password" value={key} autoComplete="new-password" aria-labelledby={id} aria-describedby={details} placeholder={keySaved ? "Enter a replacement key" : "Enter API key"} onChange={(event) => setKey(event.currentTarget.value)} disabled={!isDesktop || !!busy} />
        <Button type="submit" variant="outline" disabled={!isDesktop || !key.trim() || !!busy}><KeyRoundIcon />Save key</Button>
        {keySaved && <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setConfirmKey(true)}>Remove key</Button>}
      </div>}</SettingsRow>
    </form>}
    <div className="settings-actions">
      <Button variant="outline" disabled={!isDesktop || !!busy} onClick={() => {
        setModels(null)
        void run("Testing provider connection…", async () => {
          const entries = await listAIModels(ai)
          setModels([...new Set(entries.filter(Boolean))])
          return entries.length ? "Connection successful. Select an available model or enter its ID." : "Connection successful, but no models were listed. Check that a model is available or enter its ID."
        })
      }}><PlugIcon />Test connection</Button>
      {busy && <span className="settings-inline-status" role="status"><LoaderCircleIcon className="animate-spin" aria-hidden="true" />{busy}</span>}
    </div>
    <SettingsNotice message={message} />
    {confirmKey && <SettingsConfirmation title="Remove saved API key?" description="This removes only the locally stored credential for this endpoint. It does not revoke the key at the provider." confirmLabel="Remove key" destructive onCancel={() => setConfirmKey(false)} onConfirm={() => {
      setConfirmKey(false)
      void run("Removing API key…", async () => {
        await clearAIKey(ai)
        setKeySaved(false)
        return "Saved API key removed."
      })
    }} />}
  </>
}
