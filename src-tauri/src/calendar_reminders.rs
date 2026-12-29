use std::{collections::HashMap, sync::Mutex, time::Duration};

use chrono::{
    DateTime, Datelike, Local, NaiveDate, NaiveDateTime, Offset, TimeDelta, TimeZone, Utc,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::{NotificationExt, PermissionState};

const CHECK_INTERVAL: Duration = Duration::from_secs(15);
const MAX_LOOKBACK: TimeDelta = TimeDelta::minutes(5);
const MAX_LEAD_MINUTES: u16 = 24 * 60;
const ALL_DAY_START: u16 = 9 * 60;

#[derive(Default)]
pub(crate) struct CalendarReminders(Mutex<Schedule>);

#[derive(Default, Deserialize)]
#[serde(default)]
struct Schedule {
    settings: Option<Preferences>,
    blocks: Vec<Event>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Preferences {
    notifications: bool,
    date_format: String,
    time_format: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Event {
    title: String,
    date: NaiveDate,
    start: u16,
    #[serde(default)]
    all_day: bool,
    repeat: Option<Repeat>,
    reminder: Option<u16>,
    #[serde(default)]
    exceptions: HashMap<NaiveDate, Option<Slot>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Repeat {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Deserialize)]
struct Slot {
    date: NaiveDate,
    start: u16,
}

#[derive(Clone, Serialize)]
struct Reminder {
    title: String,
    body: String,
}

impl Event {
    // Match the calendar: series start at their anchor and clamp short months.
    fn occurs_on(&self, date: NaiveDate) -> bool {
        if date <= self.date {
            return date == self.date;
        }
        match self.repeat {
            None => false,
            Some(Repeat::Daily) => true,
            Some(Repeat::Weekly) => date.weekday() == self.date.weekday(),
            Some(Repeat::Yearly) if date.month() != self.date.month() => false,
            Some(Repeat::Monthly | Repeat::Yearly) => {
                date.day() == self.date.day()
                    || (date.day() < self.date.day()
                        && date.succ_opt().is_some_and(|next| next.day() == 1))
            }
        }
    }
}

impl Schedule {
    fn due(&self, since: DateTime<Utc>, now: DateTime<Utc>, zone: &impl TimeZone) -> Vec<Reminder> {
        let Some(settings) = self.settings.as_ref().filter(|s| s.notifications) else {
            return Vec::new();
        };
        let first = since.with_timezone(zone).date_naive();
        let last = (now + TimeDelta::minutes(MAX_LEAD_MINUTES.into()))
            .with_timezone(zone)
            .date_naive();
        let mut due = Vec::new();
        for event in &self.blocks {
            let Some(lead) = event.reminder.filter(|&lead| lead <= MAX_LEAD_MINUTES) else {
                continue;
            };
            let mut check = |date: NaiveDate, start: u16| {
                let start = if event.all_day { ALL_DAY_START } else { start };
                let Some(time) = date.and_hms_opt(u32::from(start / 60), u32::from(start % 60), 0)
                else {
                    return;
                };
                let alert = local_time(zone, time) - TimeDelta::minutes(lead.into());
                if alert > since && alert <= now {
                    due.push(Reminder {
                        title: event.title.clone(),
                        body: settings.body(time, event.all_day),
                    });
                }
            };
            if event.repeat.is_none() {
                if (first..=last).contains(&event.date) {
                    check(event.date, event.start);
                }
                continue;
            }
            for date in first.iter_days().take_while(|&date| date <= last) {
                if !event.exceptions.contains_key(&date) && event.occurs_on(date) {
                    check(date, event.start);
                }
            }
            for slot in event.exceptions.values().flatten() {
                if (first..=last).contains(&slot.date) {
                    check(slot.date, slot.start);
                }
            }
        }
        due
    }
}

// Match JS Date: choose the earlier instant on overlaps, advance by the offset change in gaps.
fn local_time(zone: &impl TimeZone, time: NaiveDateTime) -> DateTime<Utc> {
    if let Some(local) = zone.from_local_datetime(&time).earliest() {
        return local.to_utc();
    }
    let offset = (1..=24)
        .find_map(|hours| {
            zone.from_local_datetime(&(time - TimeDelta::hours(hours)))
                .latest()
        })
        .map_or(0, |local| local.offset().fix().local_minus_utc());
    time.and_utc() - TimeDelta::seconds(offset.into())
}

impl Preferences {
    fn body(&self, time: NaiveDateTime, all_day: bool) -> String {
        let date = time.format(match self.date_format.as_str() {
            "iso" => "%Y-%m-%d",
            "day-first" => "%d/%m/%Y",
            "month-first" => "%m/%d/%Y",
            _ => "%b %-d",
        });
        if all_day {
            format!("{date} · All-day event")
        } else {
            let start = time.format(match self.time_format.as_str() {
                "12h" => "%-I:%M %p",
                _ => "%H:%M",
            });
            format!("{date} · Starts at {start}")
        }
    }
}

pub(crate) fn update(app: &AppHandle, raw: Option<&str>) {
    let mut schedule: Schedule = raw.map_or_else(Schedule::default, |raw| {
        serde_json::from_str(raw).unwrap_or_else(|error| {
            eprintln!("Could not load calendar reminders: {error}");
            Schedule::default()
        })
    });
    schedule.blocks.retain(|event| event.reminder.is_some());
    if let Ok(mut state) = app.state::<CalendarReminders>().0.lock() {
        *state = schedule;
    }
}

pub(crate) fn start(app: AppHandle) {
    match crate::workspace::read_workspace(app.clone()) {
        Ok(raw) => update(&app, raw.as_deref()),
        Err(error) => eprintln!("Could not load calendar reminders: {error}"),
    }
    tauri::async_runtime::spawn(async move {
        let mut timer = tokio::time::interval(CHECK_INTERVAL);
        timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut last = Utc::now() - TimeDelta::seconds(CHECK_INTERVAL.as_secs() as i64);
        loop {
            timer.tick().await;
            let now = Utc::now();
            let since = last.max(now - MAX_LOOKBACK);
            last = now;
            let reminders = app
                .state::<CalendarReminders>()
                .0
                .lock()
                .map_or_else(|_| Vec::new(), |schedule| schedule.due(since, now, &Local));
            for reminder in reminders {
                let notification = app.notification();
                if !matches!(
                    notification.permission_state(),
                    Ok(PermissionState::Granted)
                ) || notification
                    .builder()
                    .title(&reminder.title)
                    .body(&reminder.body)
                    .show()
                    .is_err()
                {
                    let _ = app.emit_to("main", "calendar-reminder", reminder);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn schedule(enabled: bool, blocks: Value) -> Schedule {
        serde_json::from_value(json!({
            "settings": { "notifications": enabled, "dateFormat": "iso", "timeFormat": "12h" },
            "blocks": blocks,
        }))
        .unwrap()
    }

    fn due_at(schedule: &Schedule, now: &str) -> Vec<Reminder> {
        let now: DateTime<Utc> = now.parse().unwrap();
        schedule.due(now - TimeDelta::seconds(15), now, &Utc)
    }

    #[test]
    fn all_day_reminder_can_fall_on_the_previous_date() {
        let blocks = json!([
            { "title": "Conference", "date": "2027-01-01", "start": 0, "allDay": true, "reminder": 1440 },
            { "title": "No reminder", "date": "2026-12-31", "start": 540 }
        ]);
        let now = "2026-12-31T09:00:00Z";
        let disabled = schedule(false, blocks.clone());
        assert!(due_at(&disabled, now).is_empty());
        let enabled = schedule(true, blocks);
        let due = due_at(&enabled, now);
        assert_eq!(due.len(), 1);
        assert_eq!(due[0].title, "Conference");
        assert_eq!(due[0].body, "2027-01-01 · All-day event");
        assert!(due_at(&enabled, "2026-12-31T09:00:15Z").is_empty());
    }

    #[test]
    fn monthly_reminders_follow_moves_cancellations_and_short_months() {
        let schedule = schedule(
            true,
            json!([{
                "title": "Monthly review", "date": "2027-01-31", "start": 600, "repeat": "monthly", "reminder": 15,
                "exceptions": { "2027-03-31": null, "2027-04-30": { "date": "2027-04-29", "start": 660 } }
            }]),
        );
        assert_eq!(
            due_at(&schedule, "2027-02-28T09:45:00Z")[0].title,
            "Monthly review"
        );
        assert!(due_at(&schedule, "2027-03-31T09:45:00Z").is_empty());
        assert!(due_at(&schedule, "2027-04-30T09:45:00Z").is_empty());
        assert_eq!(
            due_at(&schedule, "2027-04-29T10:45:00Z")[0].body,
            "2027-04-29 · Starts at 11:00 AM"
        );
    }
}
