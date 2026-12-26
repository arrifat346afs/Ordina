import { useId, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export function SettingsCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <Card size="sm" className="settings-card">
    <CardHeader><CardTitle><h3>{title}</h3></CardTitle>{description && <CardDescription>{description}</CardDescription>}</CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
}

export function SettingsRow({ label, description, children }: {
  label: string; description?: string; children: (label: string, description?: string) => ReactNode
}) {
  const id = useId()
  return <div className="settings-row">
    <div><p id={id}>{label}</p>{description && <small id={`${id}-description`}>{description}</small>}</div>
    <div className="settings-row-control">{children(id, description ? `${id}-description` : undefined)}</div>
  </div>
}

export function SettingsToggle({ label, description, checked, onChange, disabled }: {
  label: string; description?: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean
}) {
  return <SettingsRow label={label} description={description}>{(id, details) => (
    <Checkbox role="switch" className="settings-switch" aria-labelledby={id} aria-describedby={details} checked={checked} onCheckedChange={onChange} disabled={disabled} />
  )}</SettingsRow>
}

export function SettingsSelect<T extends string>({ label, description, value, items, onChange, disabled }: {
  label: string; description?: string; value: T; items: readonly { value: T; label: string }[]; onChange: (value: T) => void; disabled?: boolean
}) {
  return <SettingsRow label={label} description={description}>{(id, details) => (
    <Select value={value} items={items} onValueChange={(value) => { if (value !== null) onChange(value) }} disabled={disabled}>
      <SelectTrigger aria-labelledby={id} aria-describedby={details} className="settings-select"><SelectValue /></SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>{items.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
    </Select>
  )}</SettingsRow>
}

export type SettingsMessage = { kind: "error" | "success" | "info"; text: string }
export function SettingsNotice({ message }: { message: SettingsMessage | null }) {
  return message && <p className="settings-notice" role={message.kind === "error" ? "alert" : "status"} data-kind={message.kind}>{message.text}</p>
}

export function SettingsConfirmation({ title, description, confirmLabel, destructive, onCancel, onConfirm }: {
  title: string; description: string; confirmLabel: string; destructive?: boolean; onCancel: () => void; onConfirm: () => void
}) {
  return <Dialog open onOpenChange={(open) => { if (!open) onCancel() }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      <DialogFooter>
        <Button variant="outline" autoFocus onClick={onCancel}>Cancel</Button>
        <Button variant={destructive ? "destructive" : "default"} onClick={onConfirm}>{confirmLabel}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}

export function settingsError(error: unknown): string {
  return error instanceof Error ? error.message : typeof error === "string" ? error : "Something went wrong. Please try again."
}
