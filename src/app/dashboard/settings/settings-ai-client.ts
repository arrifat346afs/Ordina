import { Channel, invoke } from "@tauri-apps/api/core"
import { providerEndpoints, type AISettings } from "./settings-model"

type ProviderConnection = Pick<AISettings, "provider" | "endpoint">

export function providerConnection({ provider, endpoint }: ProviderConnection) {
  if (provider === "chatgpt") return { provider, endpoint: providerEndpoints.chatgpt }
  const address = endpoint.trim()
  let url: URL
  try { url = new URL(address) } catch { throw new Error("Enter a complete provider URL, including http:// or https://.") }
  if (url.username || url.password || url.search || url.hash) throw new Error("The endpoint cannot contain credentials, query parameters, or a fragment.")
  if (provider === "cloud") {
    if (url.protocol !== "https:") throw new Error("Cloud providers require an HTTPS endpoint.")
  } else if (!["http:", "https:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Local providers must use a localhost, 127.0.0.1, or [::1] endpoint.")
  }
  return { provider, endpoint: address }
}

export function listAIModels(connection: ProviderConnection) {
  return invoke<string[]>("ai_models", providerConnection(connection))
}

export function hasAIKey(connection: ProviderConnection) {
  return invoke<boolean>("ai_has_key", providerConnection(connection))
}

export function saveAIKey(connection: ProviderConnection, key: string) {
  return invoke<void>("ai_set_key", { ...providerConnection(connection), key })
}

export function clearAIKey(connection: ProviderConnection) {
  return invoke<void>("ai_clear_key", providerConnection(connection))
}

function completionModel(settings: AISettings) {
  if (!settings.enabled) throw new Error("AI features are off. Enable them in Settings first.")
  const model = settings.model.trim()
  if (!model) throw new Error("Choose a model in Settings first.")
  return model
}

export function requestAIAssistance(settings: AISettings, prompt: string, consent: boolean) {
  const model = completionModel(settings)
  if (settings.provider === "chatgpt") return requestChatGPT(settings, model, prompt, consent)
  if (settings.provider === "cloud" && !consent) throw new Error("Confirm before sending note content to a cloud provider.")
  return invoke<string>("ai_complete", { ...providerConnection(settings), model, prompt, consent })
}

export function requestAIChatStream(settings: AISettings, prompt: string, onDelta: (delta: string) => void): Promise<string> {
  const model = completionModel(settings)
  if (settings.provider === "chatgpt") return requestChatGPT(settings, model, prompt, true, onDelta)
  if (settings.provider === "cloud") throw new Error("Workspace chat requires a local AI provider.")
  return invoke<string>("ai_chat_stream", { ...providerConnection(settings), model, prompt, onDelta: new Channel<string>(onDelta) })
}

export type ChatGPTAccount = { clientId: string; email: string | null; connected: boolean }
export type ChatGPTModel = { slug: string; display_name: string }
export const chatGPTUsageUrl = "https://chatgpt.com/settings/usage"

export function listChatGPTAccounts() {
  return invoke<ChatGPTAccount[]>("chatgpt_accounts")
}

export function signInToChatGPT(clientId?: string, consent = false) {
  return invoke<{ account: ChatGPTAccount; firstPlanUse: boolean }>("chatgpt_sign_in", { clientId, consent })
}

export function signOutOfChatGPT(clientId: string) {
  return invoke<boolean>("chatgpt_sign_out", { clientId })
}

export function listChatGPTModels(clientId: string) {
  return invoke<ChatGPTModel[]>("chatgpt_models", { clientId })
}

function requestChatGPT(settings: AISettings, model: string, prompt: string, consent: boolean, onDelta?: (delta: string) => void) {
  if (!consent) throw new Error("Approve sending this content before using ChatGPT.")
  if (!settings.chatgptAccount) throw new Error("Connect a ChatGPT account in Settings first.")
  return invoke<string>("chatgpt_complete", {
    clientId: settings.chatgptAccount, model, prompt, consent, preview: !!onDelta, onDelta: new Channel<string>(onDelta),
  })
}
