import { invoke, isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/sonner"
import { formatWorkspaceDate } from "../settings/settings-model"
import { useSettingsStore } from "../settings/settings-store"
import { useTimeBlocksStore } from "../stores/time-blocks-store"
import { dateFromKey, dateKey } from "../task-model"
import { offsetDay } from "../today/today-model"
import { formatEventMinute } from "./calendar-format"
import { calendarOccurrences, eventDateTime } from "./calendar-model"

const minute = 60_000
const interval = 15_000
export const allDayReminderMinute = 9 * 60

export const reminderOptions = [
  { value: 0, label: "At start" },
  { value: 5, label: "5 minutes before" },
  { value: 15, label: "15 minutes before" },
  { value: 30, label: "30 minutes before" },
  { value: 60, label: "1 hour before" },
  { value: 1440, label: "1 day before" },
] as const

export async function requestCalendarReminderPermission(): Promise<boolean> {
  try {
    if (isTauri()) return await invoke<boolean>("request_calendar_notifications")
    if (typeof Notification !== "undefined") {
      return Notification.permission === "granted" || (Notification.permission === "default" && await Notification.requestPermission() === "granted")
    }
  } catch {
    // This platform may not support system notifications; the app can still show reminders.
  }
  return false
}

function notify(title: string, body: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body })
      return
    }
  } catch {
    // Fall back to an in-app reminder when native delivery is unavailable.
  }
  toast.warning(title, { description: body, richColors: true })
}

export function CalendarReminders() {
  const enabled = useSettingsStore((state) => state.settings.notifications)
  const lastCheck = useRef(0)

  useEffect(() => {
    if (!enabled) {
      lastCheck.current = 0
      return
    }
    if (isTauri()) {
      const subscription = listen<{ title: string; body: string }>("calendar-reminder", ({ payload }) => {
        toast.warning(payload.title, { description: payload.body, richColors: true })
      }).catch((error) => console.error("Could not monitor calendar reminders", error))
      return () => { void subscription.then((unlisten) => unlisten?.()) }
    }

    function check() {
      const now = Date.now()
      const since = Math.max(lastCheck.current || now - interval, now - 5 * minute)
      lastCheck.current = now
      if (now <= since) return
      const blocks = useTimeBlocksStore.getState().blocks.filter((block) => block.reminder !== undefined)
      if (!blocks.length) return
      const first = dateKey(new Date(since))
      const last = dateKey(new Date(now + reminderOptions[reminderOptions.length - 1].value * minute))
      const days = [first]
      while (days[days.length - 1] < last) days.push(offsetDay(days[days.length - 1], 1))
      const { timeFormat, dateFormat } = useSettingsStore.getState().settings
      for (const events of calendarOccurrences(blocks, days).values()) {
        for (const event of events) {
          const { allDay, title, reminder } = event.block
          if (reminder === undefined) continue
          const start = eventDateTime(event.date, allDay ? allDayReminderMinute : event.start).getTime()
          const alert = start - reminder * minute
          if (alert > since && alert <= now) {
            const timing = allDay ? "All-day event" : `Starts at ${formatEventMinute(event.start, timeFormat)}`
            const date = formatWorkspaceDate(dateFromKey(event.date), dateFormat, { month: "short", day: "numeric" })
            notify(title, `${date} · ${timing}`)
          }
        }
      }
    }

    check()
    const timer = window.setInterval(check, interval)
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", check)
    }
  }, [enabled])

  return <Toaster />
}
