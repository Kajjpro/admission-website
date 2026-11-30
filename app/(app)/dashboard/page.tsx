import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarClock, Compass, MapPin } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getGradeView } from "@/lib/grade";
import { createClient } from "@/lib/supabase/server";
import { activityReadiness, essayReadiness, profileReadiness, recReadiness, testingReadiness} from "@/lib/readiness";
import { ReadinessPanel } from "./readiness-panel";
import { nextDeadline } from "@/lib/universities";
import { daysUntil, formatDate, formatDateTime } from "@/lib/utils";
import { Badge, Card, CardHeader } from "@/components/ui";
import type { CounselorTask, Essay, LetterStatus, RoadmapTask, TaskStatus, University } from "@/lib/types";
import { getPracticeStats } from "@/lib/practice";
import { TodayCard } from "@/components/practice/today-card";
import { relativeDay, timeLabel } from "@/lib/meetings";
import { RoadmapChecklist } from "./roadmap-checklist";
import { CounselorTasks } from "./counselor-tasks";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const profile = await requireProfile();
  if (profile.role === "counselor") redirect("/counselor");

  const grade = await getGradeView(profile);
  const supabase = await createClient();

  const recentFeedback = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [practice, tasks, progress, essays, scores, activities, recs, list, honors, assigned, feedback, letter, booked] = await Promise.all([
    getPracticeStats(supabase, profile.id),
    supabase.from("roadmap_tasks").select("*").eq("grade_level", grade).order("sort_order"),
    supabase.from("user_task_progress").select("task_id, status").eq("user_id", profile.id),
    supabase.from("user_essays").select("id, title, review_status, word_count, meeting_at, needs_in_person_meeting").eq("user_id", profile.id),
    supabase.from("test_scores").select("test_type, total_score, is_official").eq("user_id", profile.id),
    supabase.from("activities").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
    supabase.from("recommenders").select("status").eq("user_id", profile.id),
    supabase.from("user_universities").select("round, universities(id, name, country, deadlines)").eq("user_id", profile.id),
    supabase.from("honors").select("id", { count: "exact", head: true }).eq("user_id", profile.id),
    // Open tasks plus anything finished in the last week, newest due first.
    supabase.from("counselor_tasks").select("*").eq("student_id", profile.id)
      .or(`done_at.is.null,done_at.gte.${new Date(Date.now() - 7 * 86_400_000).toISOString()}`)
      .order("due_date", { ascending: true, nullsFirst: false }),
    supabase.from("profile_reviews").select("reviewed_at").eq("student_id", profile.id).eq("status", "reviewed")
      .gte("reviewed_at", recentFeedback).order("reviewed_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("counselor_letters").select("status").eq("student_id", profile.id).maybeSingle(),
    supabase.from("meetings").select("id, starts_at, ends_at, topic, location").eq("student_id", profile.id).eq("status", "booked")
      .gt("ends_at", new Date().toISOString()).order("starts_at").limit(3),
  ]);

  const statusByTask = Object.fromEntries((progress.data ?? []).map((p) => [p.task_id, p.status as TaskStatus]));
  const essayRows = (essays.data ?? []) as Pick<Essay, "id" | "title" | "review_status" | "word_count" | "meeting_at" | "needs_in_person_meeting">[];

  const readiness = [
    essayReadiness(essayRows),
    testingReadiness(scores.data ?? [], profile),
    activityReadiness(activities.count ?? 0),
    recReadiness(recs.data ?? [], (letter.data ?? null) as { status: LetterStatus } | null),
    profileReadiness({
      profile,
      scores: scores.data?.length ?? 0,
      activities: activities.count ?? 0,
      honors: honors.count ?? 0,
      essaysWithWords: essayRows.filter((e) => e.word_count > 0).length,
      recommenders: (recs.data?.length ?? 0) + (letter.data ? 1 : 0),
    }),
  ];

  type ListRow = { round: string | null; universities: Pick<University, "id" | "name" | "country" | "deadlines"> };
  const deadlines = ((list.data ?? []) as unknown as ListRow[])
    .map((row) => ({ uni: row.universities, deadline: nextDeadline(row.universities, row.round) ?? nextDeadline(row.universities) }))
    .filter((d): d is { uni: ListRow["universities"]; deadline: NonNullable<typeof d.deadline> } => Boolean(d.deadline))
    .sort((a, b) => a.deadline.date!.localeCompare(b.deadline.date!))
    .slice(0, 5);

  const meetings = essayRows
    .filter((e) => e.meeting_at && daysUntil(e.meeting_at) >= 0)
    .sort((a, b) => a.meeting_at!.localeCompare(b.meeting_at!));

  const firstName = profile.full_name?.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{firstName ? `Hi, ${firstName}` : "Dashboard"}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Showing the grade {grade} roadmap{grade !== profile.grade_level && profile.grade_level ? ` (you're in grade ${profile.grade_level})` : ""}.
        </p>
      </div>

      <CounselorTasks tasks={(assigned.data ?? []) as CounselorTask[]} feedbackAt={feedback.data?.reviewed_at ?? null} />

      <TodayCard stats={practice} goal={profile.daily_goal} />

      <Link href="/admissions" className="group flex items-center gap-4 rounded-lg border border-line bg-white p-5 transition-colors hover:border-accent">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <Compass className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">How admissions works</p>
          <p className="text-sm text-slate-600">How readers rate your file, who you're compared with, and a reader card for your profile.</p>
        </div>
        <ArrowRight className="size-5 shrink-0 text-accent transition-transform group-hover:translate-x-0.5" />
      </Link>

      <ReadinessPanel items={readiness} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader
            title={`Grade ${grade} roadmap`}
            description={`${(tasks.data ?? []).filter((t) => statusByTask[t.id] === "completed").length} of ${tasks.data?.length ?? 0} done`}
          />
          <RoadmapChecklist tasks={(tasks.data ?? []) as RoadmapTask[]} statusByTask={statusByTask} />
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Upcoming deadlines" action={<Link href="/universities" className="text-xs font-medium text-accent">All universities</Link>} />
            {deadlines.length ? (
              <ul className="divide-y divide-line">
                {deadlines.map(({ uni, deadline }) => (
                  <DeadlineRow key={uni.id} title={uni.name} subtitle={`${deadline.round} · ${formatDate(deadline.date)}`} days={daysUntil(deadline.date!)} />
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-sm text-slate-500">
                Add universities to your list to see their deadlines here.
              </p>
            )}
          </Card>

          <Card>
            <CardHeader title="Meetings" action={<Link href="/meetings" className="text-xs font-medium text-accent">Book a meeting</Link>} />
            {(booked.data ?? []).length || meetings.length ? (
              <ul className="divide-y divide-line">
                {(booked.data ?? []).map((m) => (
                  <li key={m.id}>
                    <Link href="/meetings" className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                      <CalendarClock className="size-4 shrink-0 text-accent" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{relativeDay(m.starts_at)}, {timeLabel(m.starts_at)}</p>
                        <p className="truncate text-xs text-slate-500">{[m.topic, m.location].filter(Boolean).join(" · ") || "With your counsellor"}</p>
                      </div>
                    </Link>
                  </li>
                ))}
                {meetings.map((e) => (
                  <li key={e.id}>
                    <Link href={`/essays/${e.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                      <CalendarClock className="size-4 shrink-0 text-sky-600" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{e.title}</p>
                        <p className="text-xs text-slate-500">{formatDateTime(e.meeting_at)}</p>
                      </div>
                      <Badge tone="sky" className="ml-auto">Essay</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-5 py-5 text-sm text-slate-500">
                Nothing booked.{" "}
                <Link href="/meetings" className="font-medium text-accent">Pick a time with your counsellor</Link>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function DeadlineRow({ title, subtitle, days }: { title: string; subtitle: string; days: number }) {
  const tone = days <= 14 ? "rose" : days <= 45 ? "amber" : "neutral";
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <MapPin className="size-4 shrink-0 text-slate-400" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-xs text-slate-500">{subtitle}</p>
      </div>
      <Badge tone={tone} className="tabular-nums">{days === 0 ? "Today" : `${days}d`}</Badge>
    </li>
  );
}

