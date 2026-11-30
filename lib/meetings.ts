import type { Availability } from "./types";
import { TIME_ZONE } from "./site";

/** Ulaanbaatar is UTC+8 all year (no daylight saving), so slot times can be built with a fixed offset. */
const OFFSET = "+08:00";

export const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export interface Slot {
  startsAt: string;
  endsAt: string;
  location: string | null;
}
export interface SlotDay {
  date: string;
  slots: Slot[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h! * 60 + m!;
};
const fromMinutes = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** Today's date in the school's time zone, as YYYY-MM-DD. */
export function schoolToday(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function isoWeekday(date: string) {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Open slots for the next `days` days, without the ones already booked or starting within the hour. */
export function openSlots(hours: Availability[], busy: { starts_at: string; ends_at: string }[], days = 14, now = new Date()): SlotDay[] {
  const earliest = now.getTime() + 60 * 60 * 1000;
  const taken = busy.map((b) => [new Date(b.starts_at).getTime(), new Date(b.ends_at).getTime()] as const);
  const today = schoolToday(now);
  const result: SlotDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const weekday = isoWeekday(date);
    const slots: Slot[] = [];
    for (const h of hours.filter((a) => a.weekday === weekday)) {
      for (let m = toMinutes(h.start_time); m + h.slot_minutes <= toMinutes(h.end_time); m += h.slot_minutes) {
        const start = new Date(`${date}T${fromMinutes(m)}:00${OFFSET}`);
        const end = new Date(start.getTime() + h.slot_minutes * 60_000);
        if (start.getTime() < earliest) continue;
        if (taken.some(([s, e]) => s < end.getTime() && e > start.getTime())) continue;
        slots.push({ startsAt: start.toISOString(), endsAt: end.toISOString(), location: h.location });
      }
    }
    slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const unique = slots.filter((s, idx) => idx === 0 || s.startsAt !== slots[idx - 1]!.startsAt);
    if (unique.length) result.push({ date, slots: unique });
  }
  return result;
}

export function slotCount(h: Pick<Availability, "start_time" | "end_time" | "slot_minutes">) {
  return Math.max(0, Math.floor((toMinutes(h.end_time) - toMinutes(h.start_time)) / h.slot_minutes));
}

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
export const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions = {}) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00${OFFSET}` : iso).toLocaleDateString("en-GB", { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short", ...opts });
export const shortTime = (t: string) => t.slice(0, 5);

export function relativeDay(iso: string, now = new Date()) {
  const date = iso.length === 10 ? iso : new Date(iso).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
  const today = schoolToday(now);
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  return dayLabel(iso);
}

/** Builds a school-time timestamp from a date and HH:MM. */
export function schoolTime(date: string, time: string) {
  return new Date(`${date}T${time}:00${OFFSET}`).toISOString();
}

export function googleCalendarUrl(m: { starts_at: string; ends_at: string; location: string | null; topic: string | null }, title: string) {
  const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${fmt(m.starts_at)}/${fmt(m.ends_at)}`,
    details: m.topic ? `Topic: ${m.topic}` : "",
    location: m.location ?? "",
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}
