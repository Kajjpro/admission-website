import { NextResponse } from "next/server";
import { deliverPendingEmails, heartbeat, sendMeetingReminders, sendWeeklyDigests } from "@/lib/jobs";
import { TIME_ZONE } from "@/lib/site";

export const maxDuration = 60;

/**
 * Runs once a day (vercel.json, 00:00 UTC = 08:00 in Ulaanbaatar). It also keeps the free
 * Supabase project awake: projects with no activity for 7 days are paused.
 */
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  if (!expected || request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const weekday = new Date().toLocaleDateString("en-US", { timeZone: TIME_ZONE, weekday: "long" });
  const url = new URL(request.url);
  const forceDigest = url.searchParams.get("digest") === "1";

  const emails = await deliverPendingEmails();
  const reminders = await sendMeetingReminders();
  const digests = weekday === "Monday" || forceDigest ? await sendWeeklyDigests() : 0;
  const summary = `emails ${emails.sent} sent${emails.failed ? `, ${emails.failed} failed` : ""}; reminders ${reminders}; digests ${digests}`;
  const ok = await heartbeat("daily", summary);

  return NextResponse.json({ ok, summary });
}
