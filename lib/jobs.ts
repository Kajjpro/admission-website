import "server-only";
import { after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { supabaseKey, supabaseUrl } from "./supabase/env";
import { emailConfigured, sendEmail } from "./email";
import { nextDeadline } from "./universities";
import { TIME_ZONE } from "./site";
import type { University } from "./types";

/**
 * Background work: emailing notifications, meeting reminders, the weekly summary.
 * It runs as the anonymous role and proves itself with CRON_SECRET, which the database checks.
 */
function jobClient() {
  return createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
const secret = () => process.env.CRON_SECRET ?? "";

const BUTTON: Record<string, string> = {
  essay_submitted: "Review the essay",
  essay_reply: "Open the essay",
  essay_reviewed: "See the feedback",
  essay_comment: "See the comments",
  essay_meeting: "Open the essay",
  profile_submitted: "Review the profile",
  profile_reviewed: "See the feedback",
  task: "See your tasks",
  letter_requested: "Open the letter workspace",
  letter_done: "Open Recommendations",
  comment: "Reply",
  meeting_booked: "See meetings",
  meeting_cancelled: "See meetings",
  site_error: "Open site health",
  signup: "See new sign-ups",
};

/** Emails every notification that hasn't been emailed yet. Safe to call often. */
export async function deliverPendingEmails() {
  if (!emailConfigured() || !secret()) return { sent: 0, failed: 0 };
  const db = jobClient();
  let sent = 0;
  let failed = 0;
  for (let round = 0; round < 5; round++) {
    const { data, error } = await db.rpc("job_claim_emails", { secret: secret(), max_rows: 25 });
    if (error) {
      console.error("[jobs] claim emails:", error.message);
      break;
    }
    const rows = (data ?? []) as { id: string; email: string; full_name: string | null; kind: string; title: string; body: string | null; href: string | null }[];
    if (!rows.length) break;
    const failedIds: string[] = [];
    await Promise.all(
      rows.map(async (n) => {
        const ok = await sendEmail({
          to: n.email,
          subject: n.title,
          lines: [n.title, ...(n.body ? [n.body] : [])],
          button: n.href ? { label: BUTTON[n.kind] ?? "Open", href: n.href } : undefined,
        });
        if (ok) sent++;
        else failedIds.push(n.id);
      }),
    );
    if (failedIds.length) {
      failed += failedIds.length;
      await db.rpc("job_unclaim_emails", { secret: secret(), ids: failedIds });
      break;
    }
  }
  return { sent, failed };
}

/** Sends any new notification emails after the response, so the person doesn't wait. */
export function queueEmails() {
  after(async () => {
    try {
      await deliverPendingEmails();
    } catch (e) {
      console.error("[jobs] deliver:", e);
    }
  });
}

export function meetingTime(iso: string, opts: Intl.DateTimeFormatOptions = {}) {
  return new Date(iso).toLocaleString("en-GB", { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", ...opts });
}

export async function sendMeetingReminders() {
  if (!emailConfigured() || !secret()) return 0;
  const { data, error } = await jobClient().rpc("job_claim_meeting_reminders", { secret: secret() });
  if (error) {
    console.error("[jobs] reminders:", error.message);
    return 0;
  }
  type Row = { id: string; starts_at: string; ends_at: string; topic: string | null; location: string | null; student_email: string | null; student_name: string | null; student_ok: boolean; counselor_email: string | null; counselor_name: string | null; counselor_ok: boolean };
  let count = 0;
  for (const m of (data ?? []) as Row[]) {
    const when = `${meetingTime(m.starts_at)}–${meetingTime(m.ends_at, { weekday: undefined, day: undefined, month: undefined })}`;
    const details = [m.location && `Where: ${m.location}`, m.topic && `Topic: ${m.topic}`].filter(Boolean).join("\n");
    if (m.student_ok && m.student_email) {
      count += Number(await sendEmail({ to: m.student_email, subject: `Reminder: meeting with ${m.counselor_name ?? "your counsellor"}, ${meetingTime(m.starts_at)}`, lines: [`Your meeting with ${m.counselor_name ?? "your counsellor"} is coming up`, when, ...(details ? [details] : []), "Bring your questions. If you can't make it, cancel so someone else can have the time."], button: { label: "See or cancel", href: "/meetings" } }));
    }
    if (m.counselor_ok && m.counselor_email) {
      count += Number(await sendEmail({ to: m.counselor_email, subject: `Reminder: meeting with ${m.student_name ?? "a student"}, ${meetingTime(m.starts_at)}`, lines: [`Meeting with ${m.student_name ?? "a student"}`, when, ...(details ? [details] : [])], button: { label: "See meetings", href: "/counselor/meetings" } }));
    }
  }
  return count;
}

type DigestStudent = {
  id: string; email: string; name: string | null; counselor: string | null; wants: boolean;
  open_tasks: number; overdue_tasks: number; last_practice: string | null; last_essay_edit: string | null;
  next_meeting: string | null; unread: number;
  universities: { name: string; round: string | null; status: string; deadlines: University["deadlines"] }[];
};
type DigestCounselor = { id: string; email: string; name: string | null; wants: boolean; letters: number; essays: number; reviews: number; meetings: number };

const daysAgo = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function upcomingDeadlines(s: DigestStudent, withinDays: number) {
  return s.universities
    .filter((u) => !["submitted", "admitted", "rejected", "waitlisted"].includes(u.status))
    .map((u) => ({ uni: u.name, d: nextDeadline({ deadlines: u.deadlines ?? [] }, u.round) ?? nextDeadline({ deadlines: u.deadlines ?? [] }) }))
    .filter((x): x is { uni: string; d: NonNullable<typeof x.d> } => Boolean(x.d?.date))
    .map((x) => ({ ...x, days: Math.ceil((new Date(`${x.d.date}T00:00:00Z`).getTime() - Date.now()) / 86_400_000) }))
    .filter((x) => x.days >= 0 && x.days <= withinDays)
    .sort((a, b) => a.days - b.days);
}
const shortDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The Monday summary for every student and counsellor who hasn't turned it off. */
export async function sendWeeklyDigests() {
  if (!emailConfigured() || !secret()) return 0;
  const { data, error } = await jobClient().rpc("job_digest_data", { secret: secret() });
  if (error || !data) {
    console.error("[jobs] digest:", error?.message);
    return 0;
  }
  const { students, counselors } = data as { students: DigestStudent[]; counselors: DigestCounselor[] };
  let count = 0;

  for (const s of students) {
    if (!s.wants) continue;
    const items: string[] = [];
    if (s.open_tasks) items.push(`• ${plural(s.open_tasks, "open task")} from your counsellor${s.overdue_tasks ? ` (${s.overdue_tasks} overdue)` : ""}`);
    for (const d of upcomingDeadlines(s, 30).slice(0, 3)) items.push(`• ${d.uni} ${d.d.round}: ${shortDate(d.d.date!)} (${d.days === 0 ? "today" : `in ${plural(d.days, "day")}`})`);
    if (s.next_meeting) items.push(`• Next meeting: ${meetingTime(s.next_meeting)}`);
    const practice = daysAgo(s.last_practice);
    if (practice === null || practice >= 7) items.push(practice === null ? "• You haven't started SAT practice yet. Ten questions takes about 15 minutes." : `• Last SAT practice was ${plural(practice, "day")} ago. A short session keeps your streak going.`);
    if (s.unread) items.push(`• ${plural(s.unread, "unread update")} on the site`);
    if (!items.length) continue;
    count += Number(await sendEmail({ to: s.email, subject: "Your week ahead", lines: [`Hi ${s.name?.split(" ")[0] ?? "there"}, here's your week ahead`, items.join("\n")], button: { label: "Open your dashboard", href: "/dashboard" } }));
  }

  for (const c of counselors) {
    if (!c.wants) continue;
    const mine = students.filter((s) => s.counselor === c.id);
    const items: string[] = [];
    if (c.essays) items.push(`• ${plural(c.essays, "essay")} waiting for your review`);
    if (c.reviews) items.push(`• ${plural(c.reviews, "profile")} sent for feedback`);
    if (c.letters) items.push(`• ${plural(c.letters, "recommendation letter")} to write`);
    if (c.meetings) items.push(`• ${plural(c.meetings, "meeting")} in the next 7 days`);
    const quiet = mine.filter((s) => {
      const a = daysAgo(s.last_practice);
      const b = daysAgo(s.last_essay_edit);
      return (a === null || a >= 14) && (b === null || b >= 14);
    });
    if (quiet.length) items.push(`• Quiet for 2+ weeks: ${quiet.slice(0, 5).map((s) => s.name ?? s.email).join(", ")}${quiet.length > 5 ? ` and ${quiet.length - 5} more` : ""}`);
    const soon = mine.flatMap((s) => upcomingDeadlines(s, 14).map((d) => ({ ...d, who: s.name ?? s.email }))).sort((a, b) => a.days - b.days);
    for (const d of soon.slice(0, 6)) items.push(`• ${d.who}: ${d.uni} ${d.d.round}, ${shortDate(d.d.date!)} (${d.days === 0 ? "today" : `in ${plural(d.days, "day")}`})`);
    if (!items.length) continue;
    count += Number(await sendEmail({ to: c.email, subject: "Your counselling week", lines: [`Hi ${c.name?.split(" ")[0] ?? "there"}, here's what needs you this week`, items.join("\n")], button: { label: "Open the counsellor dashboard", href: "/counselor" } }));
  }
  return count;
}

export async function heartbeat(job: string, note?: string) {
  if (!secret()) return false;
  const { data } = await jobClient().rpc("job_heartbeat", { secret: secret(), job_name: job, note: note ?? null });
  return data === true;
}
