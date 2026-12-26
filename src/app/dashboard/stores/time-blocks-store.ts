import { create } from "zustand"
import { removeOccurrence, rescheduleBlock } from "../calendar/calendar-model"
import type { TimeBlock } from "../today/today-model"
import { initialWorkspace, saveWorkspace } from "./workspace-storage"

type TimeBlocksStore = {
  blocks: TimeBlock[]
  saveBlock: (block: TimeBlock) => void
  deleteBlock: (id: string) => void
  moveBlock: (id: string, scheduledDate: string, date: string, start?: number) => void
  deleteOccurrence: (id: string, scheduledDate: string) => void
}

export const useTimeBlocksStore = create<TimeBlocksStore>((set) => {
  function updateBlock(id: string, update: (block: TimeBlock) => TimeBlock) {
    set((state) => {
      const i = state.blocks.findIndex((block) => block.id === id)
      if (i < 0) return state
      const next = update(state.blocks[i])
      if (next === state.blocks[i]) return state
      const blocks = state.blocks.slice()
      blocks[i] = next
      return { blocks }
    })
  }

  return {
    blocks: initialWorkspace.blocks,
    saveBlock: (block) => set(({ blocks }) => ({
      blocks: blocks.some(({ id }) => id === block.id) ? blocks.map((current) => current.id === block.id ? block : current) : [...blocks, block],
    })),
    deleteBlock: (id) => set(({ blocks }) => ({ blocks: blocks.filter((block) => block.id !== id) })),
    moveBlock: (id, scheduledDate, date, start) => updateBlock(id, (block) => rescheduleBlock(block, scheduledDate, date, start)),
    deleteOccurrence: (id, scheduledDate) => updateBlock(id, (block) => block.repeat ? removeOccurrence(block, scheduledDate) : block),
  }
})

useTimeBlocksStore.subscribe(({ blocks }, previous) => {
  if (blocks !== previous.blocks) saveWorkspace({ blocks })
})
