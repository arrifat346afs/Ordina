import { CalendarDaysIcon, PlusIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useTimeBlocksStore } from "../stores/time-blocks-store"
import { formatDue } from "../task-model"
import { formatTime, layoutBlocks, type TimeBlock } from "./today-model"

const times = Array.from({ length: 97 }, (_, i) => ({ value: i * 15, label: formatTime(i * 15) }))
const startTimes = times.slice(0, -1)
const endTimes = times.slice(1)

export function DayTimeline({ blocks, onAdd, onEdit }: { blocks: readonly TimeBlock[]; onAdd: () => void; onEdit: (block: TimeBlock) => void }) {
  const start = Math.floor(Math.min(9 * 60, blocks[0]?.start ?? Infinity) / 60)
  const end = Math.ceil(blocks.reduce((latest, block) => Math.max(latest, block.end), 18 * 60) / 60)
  const rows = Array.from({ length: end - start + 1 }, (_, index) => start + index)
  const duration = (end - start) * 60

  return (
    <Card className="today-panel" aria-labelledby="today-timeline-title">
      <div className="today-panel-heading"><CalendarDaysIcon /><h2 id="today-timeline-title">Day timeline</h2><Button variant="outline" size="sm" onClick={onAdd}><PlusIcon />Time block</Button></div>
      <div className="today-timeline" style={{ gridTemplateRows: `repeat(${rows.length - 1}, var(--timeline-hour)) 0` }}>
        {rows.map((hour) => <div className="today-timeline-hour" key={hour}><span>{formatTime(hour * 60)}</span></div>)}
        <div className="today-timeline-track" style={{ gridRow: `1 / ${rows.length}` }}>
          {blocks.length === 0 && <p className="today-timeline-empty">No time blocks scheduled.</p>}
          {layoutBlocks(blocks).map(({ block, column, columns }) => <button
            key={block.id}
            type="button"
            className="today-time-block"
            aria-label={`Edit ${block.title}, ${formatTime(block.start)} to ${formatTime(block.end)}`}
            title={`${block.title} · ${formatTime(block.start)}–${formatTime(block.end)}`}
            style={{
              insetBlockStart: `${(block.start - start * 60) / duration * 100}%`,
              blockSize: `${(block.end - block.start) / duration * 100}%`,
              insetInlineStart: `${column / columns * 100}%`,
              inlineSize: `calc(${100 / columns}% - 3px)`,
            }}
            onClick={() => onEdit(block)}
          ><strong>{block.title}</strong><small>{formatTime(block.start)}–{formatTime(block.end)}</small></button>)}
        </div>
      </div>
    </Card>
  )
}

export function TimeBlockEditor({ day, block, onClose }: { day: string; block?: TimeBlock; onClose: () => void }) {
  const [title, setTitle] = useState(block?.title ?? "")
  const [start, setStart] = useState(block?.start ?? 9 * 60)
  const [end, setEnd] = useState(block?.end ?? 10 * 60)
  const { saveBlock, deleteBlock } = useTimeBlocksStore()
  const validRange = end > start

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validRange || !title.trim()) return
    saveBlock({ id: block?.id ?? crypto.randomUUID(), date: day, title: title.trim(), start, end })
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{block ? "Edit time block" : "New time block"}</DialogTitle><DialogDescription>{formatDue(day, true)}</DialogDescription></DialogHeader>
        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1 text-sm font-medium">Title<Input value={title} onChange={(event) => setTitle(event.currentTarget.value)} required /></label>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1"><span className="text-sm font-medium">Start</span>
              <Select items={startTimes} value={start} onValueChange={(value) => { if (value !== null) setStart(value) }}>
                <SelectTrigger className="w-full" aria-label="Start time"><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>{startTimes.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-1"><span className="text-sm font-medium">End</span>
              <Select items={endTimes} value={end} onValueChange={(value) => { if (value !== null) setEnd(value) }}>
                <SelectTrigger className="w-full" aria-label="End time"><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>{endTimes.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {!validRange && <p role="status" className="text-sm text-destructive">End time must be after start time.</p>}
          <DialogFooter>
            {block && <Button type="button" variant="destructive" onClick={() => { deleteBlock(block.id); onClose() }}>Delete block</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!validRange || !title.trim()}>Save block</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
