import { create } from "zustand"
import type { TimeBlock } from "../today/today-model"
import { initialWorkspace, saveWorkspace } from "./workspace-storage"

type TimeBlocksStore = {
  blocks: TimeBlock[]
  saveBlock: (block: TimeBlock) => void
  deleteBlock: (id: string) => void
}

export const useTimeBlocksStore = create<TimeBlocksStore>((set) => ({
  blocks: initialWorkspace.blocks,
  saveBlock: (block) => set(({ blocks }) => ({
    blocks: blocks.some(({ id }) => id === block.id) ? blocks.map((current) => current.id === block.id ? block : current) : [...blocks, block],
  })),
  deleteBlock: (id) => set(({ blocks }) => ({ blocks: blocks.filter((block) => block.id !== id) })),
}))

useTimeBlocksStore.subscribe(({ blocks }, previous) => {
  if (blocks !== previous.blocks) saveWorkspace({ blocks })
})
