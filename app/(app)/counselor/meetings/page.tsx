import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { MeetingCard } from "@/components/meetings/meeting-card";
import { relativeDay } from "@/lib/meetings";
import type { Availability, Meeting } from "@/lib/types";
import { BookForStudent, HoursEditor } from "./meetings-client";

export const metadata = { title: "Meetings" };

type Row = Meeting & { student: { full_name: string | null; email: string | null } | null };

export default async function CounselorMeetingsPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const me = await requireStaff();
  const { student } = await searchParams;
  const supabase = await createClient();
  const now = new Date();

  const [{ data: rows }, { data: hours }, { data: students }] = await Promise.all([
    supabase
      .from("meetings")
      .select("*, student:profiles!meetings_student_id_fkey(full_name, email)")
      .eq("counselor_id", me.id)
      .gte("starts_at", new Date(now.getTime() - 30 * 86_400_000).toISOString())
      .order("starts_at")
      .limit(200),
    supabase.from("availability").select("*").eq("counselor_id", me.id).order("weekday").order("start_time"),
    supabase.from("profiles").select("id, full_name, email").eq("role", "student").order("full_name"),
  ]);
  const meetings = (rows ?? []) as Row[];
  const upcoming = meetings.filter((m) => m.status === "booked" && new Date(m.ends_at) > now);
  const past = meetings.filter((m) => !upcoming.includes(m)).reverse().slice(0, 10);
  const byDay = new Map<string, Row[]>();
  for (const m of upcoming) {
    const key = relativeDay(m.starts_at);
    byDay.set(key, [...(byDay.get(key) ?? []), m]);
  }
  const nameOf = (m: Row) => m.student?.full_name ?? m.student?.email ?? "Student";

  return (
    <>
      <PageHeader title="Meetings" description="Set your weekly hours and students book a slot themselves. Everyone gets a reminder email the day before." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={`Coming up (${upcoming.length})`} description="Times are Ulaanbaatar time." />
            {upcoming.length ? (
              [...byDay.entries()].map(([day, list]) => (
                <div key={day}>
                  <p className="border-b border-line bg-slate-50 px-5 py-1.5 text-xs font-semibold text-slate-500">{day} · {list.length}</p>
                  <ul className="divide-y divide-line">
                    {list.map((m) => (
                      <MeetingCard key={m.id} meeting={m} withName={nameOf(m)} withHref={`/counselor/students/${m.student_id}`} calendarTitle={`Meeting with ${nameOf(m)}`} />
                    ))}
                  </ul>
                </div>
              ))
            ) : (
              <p className="px-5 py-6 text-sm text-slate-500">
                {(hours ?? []).length ? "No meetings booked yet. Students see your open times on their Meetings page." : "Add your weekly hours on the right so students can book you."}
              </p>
            )}
          </Card>
          {past.length > 0 && (
            <Card>
              <CardHeader title="Recent and cancelled" />
              <ul className="divide-y divide-line">
                {past.map((m) => (
                  <MeetingCard key={m.id} meeting={m} withName={nameOf(m)} withHref={`/counselor/students/${m.student_id}`} calendarTitle="" past />
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <HoursEditor hours={(hours ?? []) as Availability[]} />
          <BookForStudent students={(students ?? []).map((s) => ({ id: s.id, name: s.full_name ?? s.email ?? "Student" }))} defaultStudent={student ?? ""} />
        </div>
      </div>
    </>
  );
}
