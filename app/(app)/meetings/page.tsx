import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { openSlots } from "@/lib/meetings";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { MeetingCard } from "@/components/meetings/meeting-card";
import type { Availability, Meeting } from "@/lib/types";
import { BookingPanel } from "./booking-panel";

export const metadata = { title: "Meetings" };

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  const profile = await requireProfile();
  if (profile.role === "counselor") redirect("/counselor/meetings");
  const { with: chosen } = await searchParams;
  const supabase = await createClient();

  const [{ data: staff }, { data: hours }, { data: mine }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").in("role", ["counselor", "admin"]).neq("id", profile.id).order("full_name"),
    supabase.from("availability").select("*"),
    supabase.from("meetings").select("*").eq("student_id", profile.id).order("starts_at", { ascending: false }).limit(30),
  ]);
  const all = (hours ?? []) as Availability[];
  const counselors = (staff ?? []).map((c) => ({ id: c.id, name: c.full_name ?? c.email ?? "Counsellor", hasHours: all.some((h) => h.counselor_id === c.id) }));
  const nameOf = (id: string) => counselors.find((c) => c.id === id)?.name ?? "Your counsellor";
  const withHours = counselors.filter((c) => c.hasHours);
  const selected =
    withHours.find((c) => c.id === chosen) ?? withHours.find((c) => c.id === profile.assigned_counselor_id) ?? withHours[0] ?? null;

  const now = new Date();
  const { data: busy } = selected
    ? await supabase.rpc("counselor_busy", { counselor: selected.id, from_ts: now.toISOString(), to_ts: new Date(now.getTime() + 15 * 86_400_000).toISOString() })
    : { data: [] };
  const days = selected ? openSlots(all.filter((h) => h.counselor_id === selected.id), (busy ?? []) as { starts_at: string; ends_at: string }[], 14, now) : [];

  const meetings = (mine ?? []) as Meeting[];
  const upcoming = meetings.filter((m) => m.status === "booked" && new Date(m.ends_at) > now).reverse();
  const past = meetings.filter((m) => !upcoming.includes(m)).slice(0, 8);

  return (
    <>
      <PageHeader title="Meetings" description="Book time with your counsellor. You both get a reminder email the day before." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {selected ? (
          <BookingPanel
            counselors={withHours}
            selectedId={selected.id}
            days={days}
            assignedId={profile.assigned_counselor_id}
            upcomingCount={upcoming.length}
          />
        ) : (
          <EmptyState title="No meeting times yet">
            Your counsellor hasn't opened any meeting times. When they do, you can book one here. For now, message them from your essay or profile feedback.
          </EmptyState>
        )}

        <div className="space-y-6">
          <Card>
            <CardHeader title={`Coming up${upcoming.length ? ` (${upcoming.length})` : ""}`} />
            {upcoming.length ? (
              <ul className="divide-y divide-line">
                {upcoming.map((m) => (
                  <MeetingCard key={m.id} meeting={m} withName={nameOf(m.counselor_id)} calendarTitle={`Meeting with ${nameOf(m.counselor_id)}`} />
                ))}
              </ul>
            ) : (
              <p className="px-5 py-5 text-sm text-slate-500">Nothing booked. Pick a time to book one.</p>
            )}
          </Card>
          {past.length > 0 && (
            <Card>
              <CardHeader title="Earlier" />
              <ul className="divide-y divide-line">
                {past.map((m) => (
                  <MeetingCard key={m.id} meeting={m} withName={nameOf(m.counselor_id)} calendarTitle="" past />
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
