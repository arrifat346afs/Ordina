import { invoke } from "@tauri-apps/api/core"
import type { AISettings } from "./settings-model"

type ProviderConnection = Pick<AISettings, "provider" | "endpoint">

export function providerConnection({ provider, endpoint }: ProviderConnection) {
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

export function requestAIAssistance(settings: AISettings, prompt: string, consent: boolean) {
  if (!settings.enabled) throw new Error("AI features are off. Enable them in Settings first.")
  const model = settings.model.trim()
  if (!model) throw new Error("Choose a model in Settings first.")
  if (settings.provider === "cloud" && !consent) throw new Error("Confirm before sending note content to a cloud provider.")
  return invoke<string>("ai_complete", { ...providerConnection(settings), model, prompt, consent })
}
