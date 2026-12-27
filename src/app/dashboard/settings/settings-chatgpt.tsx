import { openUrl } from "@tauri-apps/plugin-opener"
import { LoaderCircleIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { isDesktop } from "../stores/workspace-io"
import { chatGPTUsageUrl, listChatGPTAccounts, listChatGPTModels, signInToChatGPT, signOutOfChatGPT, type ChatGPTAccount, type ChatGPTModel } from "./settings-ai-client"
import { SettingsNotice, SettingsSelect, settingsError, type SettingsMessage } from "./settings-controls"
import type { AISettings } from "./settings-model"

export function ChatGPTUsageLink() {
  return <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => {
    void openUrl(chatGPTUsageUrl).catch((error) => toast.error(settingsError(error)))
  }}>Manage usage</Button>
}

export function ChatGPTSettings({ ai, onChange }: { ai: AISettings; onChange: (patch: Partial<AISettings>) => void }) {
  const [accounts, setAccounts] = useState<ChatGPTAccount[] | null>(null)
  const [models, setModels] = useState<ChatGPTModel[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<SettingsMessage | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [welcome, setWelcome] = useState(false)
  const account = accounts?.find(({ clientId }) => clientId === ai.chatgptAccount)
  const connectedId = account?.connected ? account.clientId : undefined

  useEffect(() => {
    if (!isDesktop) return
    let active = true
    void listChatGPTAccounts().then(
      (entries) => { if (active) setAccounts(entries) },
      (error) => { if (active) setMessage({ kind: "error", text: settingsError(error) }) },
    )
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!connectedId) return
    let active = true
    void listChatGPTModels(connectedId).then(
      (entries) => { if (active) setModels(entries) },
      (error) => { if (active) setCatalogError(settingsError(error)) },
    )
    return () => { active = false }
  }, [connectedId, reload])

  function resetModels() {
    setModels(null)
    setCatalogError(null)
  }

  async function run(label: string, operation: () => Promise<void>) {
    setBusy(label)
    setMessage(null)
    try { await operation() }
    catch (error) { setMessage({ kind: "error", text: settingsError(error) }) }
    finally { setBusy(null) }
  }

  function signIn(clientId?: string, consent = false) {
    void run("Finish signing in in your browser…", async () => {
      const result = await signInToChatGPT(clientId, consent)
      resetModels()
      setAccounts((current) => [...(current ?? []).filter((entry) => entry.clientId !== result.account.clientId), result.account])
      onChange({ chatgptAccount: result.account.clientId, model: "" })
      setReload((count) => count + 1)
      setWelcome(result.firstPlanUse)
      if (!result.account.connected) setMessage({ kind: "info", text: "Signed in. Allow Ordina to use your ChatGPT plan before choosing a model." })
    })
  }

  return <>
    <p className="settings-notice">Use the allowance or available credits from your eligible ChatGPT plan for Ordina’s AI requests. Your ChatGPT conversations are not imported. <ChatGPTUsageLink /></p>
    {accounts && accounts.length > 0 && <SettingsSelect label="ChatGPT account" value={account?.clientId ?? ""} items={[
      { value: "", label: "Select an account" },
      ...accounts.map(({ clientId, email, connected }) => ({
        value: clientId,
        label: `${email ?? "ChatGPT account"} · ${clientId.slice(-8)}${connected ? "" : " (not connected)"}`,
      })),
    ]} disabled={!!busy} onChange={(clientId) => {
      resetModels()
      setMessage(null)
      onChange({ chatgptAccount: clientId || undefined, model: "" })
    }} />}
    <div className="settings-actions">
      <Button variant="outline" disabled={!isDesktop || !!busy} data-oai-siwc-button="" onClick={() => signIn()}>
        {accounts?.length ? "Add a ChatGPT account" : "Continue with ChatGPT"}
      </Button>
      {account && <Button variant="outline" disabled={!!busy} data-oai-siwc-button="" onClick={() => signIn(account.clientId)}>Reconnect</Button>}
      {account && !account.connected && <Button variant="outline" disabled={!!busy} data-oai-siwc-button="" onClick={() => signIn(account.clientId, true)}>Enable plan usage</Button>}
      {account?.connected && <Button variant="ghost" disabled={!!busy} onClick={() => {
        void run("Signing out…", async () => {
          const revoked = await signOutOfChatGPT(account.clientId)
          setAccounts((current) => current?.map((entry) => entry.clientId === account.clientId ? { ...entry, connected: false } : entry) ?? [])
          resetModels()
          onChange({ model: "" })
          setMessage({ kind: revoked ? "success" : "info", text: revoked ? "Signed out of ChatGPT." : "Signed out on this device. To revoke access in ChatGPT, disconnect Ordina in ChatGPT settings." })
        })
      }}>Sign out</Button>}
      {busy && <span className="settings-inline-status" role="status"><LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />{busy}</span>}
    </div>
    {connectedId && <div className="settings-actions">
      <Button variant="outline" size="sm" disabled={!!busy} onClick={() => {
        resetModels()
        setReload((count) => count + 1)
      }}>Refresh models</Button>
    </div>}
    {connectedId && !models && !catalogError && <p className="settings-caption" role="status">Loading ChatGPT models…</p>}
    {connectedId && models?.length === 0 && <p className="settings-caption">No selectable models were listed for this ChatGPT account.</p>}
    {connectedId && models && models.length > 0 && <SettingsSelect
      label="Model" value={models.some(({ slug }) => slug === ai.model) ? ai.model : ""}
      items={[{ value: "", label: "Select a model" }, ...models.map(({ slug, display_name }) => ({ value: slug, label: display_name }))]}
      disabled={!!busy} onChange={(model) => onChange({ model })}
    />}
    <SettingsNotice message={message} />
    <SettingsNotice message={catalogError ? { kind: "error", text: catalogError } : null} />
    {welcome && <Dialog open onOpenChange={setWelcome}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>You’re using your ChatGPT plan</DialogTitle>
          <DialogDescription>Eligible AI requests from this provider use your ChatGPT plan. You can review and limit Ordina’s usage in ChatGPT settings.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <ChatGPTUsageLink />
          <Button onClick={() => setWelcome(false)}>Got it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </>
}
