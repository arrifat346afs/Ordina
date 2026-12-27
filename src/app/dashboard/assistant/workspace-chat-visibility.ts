import { useSyncExternalStore } from "react"
import { dockedChatQuery, useWorkspaceNavigationStore } from "../stores/workspace-navigation-store"
import { initialWorkspace, isDesktop } from "../stores/workspace-storage"

const dockedChat = window.matchMedia(dockedChatQuery)
const { ai } = initialWorkspace.settings
const openByDefault = isDesktop && ai.enabled && ai.provider !== "cloud" && !!ai.model.trim()

function subscribeDockedChat(update: () => void) {
  dockedChat.addEventListener("change", update)
  return () => dockedChat.removeEventListener("change", update)
}

export function useWorkspaceChat() {
  const preference = useWorkspaceNavigationStore((state) => state.chatOpen)
  const setOpen = useWorkspaceNavigationStore((state) => state.setChatOpen)
  const docked = useSyncExternalStore(subscribeDockedChat, () => dockedChat.matches)
  return { open: preference ?? (openByDefault && docked), docked, setOpen }
}
