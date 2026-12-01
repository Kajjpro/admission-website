import Link from "next/link";
import { CheckCircle2, ChevronLeft, CircleAlert } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { emailConfigured } from "@/lib/email";
import { formatDateTime, timeAgo } from "@/lib/utils";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { WaitingSignups } from "@/components/admin/waiting-signups";
import { ClearErrorsButton, TestEmailButton } from "./health-client";

export const metadata = { title: "Site health" };

type Health = { jobs: Record<string, { at: string; detail: string | null }>; unsent_emails: number; errors_24h: number; job_secret_set: boolean };

const hoursSince = (iso?: string) => (iso ? (Date.now() - new Date(iso).getTime()) / 3_600_000 : Infinity);

export default async function HealthPage() {
  await requireAdmin();
  const supabase = await createClient();
  const [{ data }, { data: errors }] = await Promise.all([
    supabase.rpc("site_health"),
    supabase.from("error_events").select("*").order("created_at", { ascending: false }).limit(50),
  ]);
  const h = (data ?? { jobs: {}, unsent_emails: 0, errors_24h: 0, job_secret_set: false }) as Health;
  const daily = h.jobs.daily;
  const backup = h.jobs.backup;

  const checks = [
    {
      ok: emailConfigured(),
      title: "Email",
      good: "Set up. Notifications, reminders and weekly summaries are being sent.",
      bad: "Not set up yet, so nobody gets emails (the bell still works). Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM in Vercel → Settings → Environment Variables, then redeploy.",
    },
    {
      ok: Boolean(process.env.CRON_SECRET) && h.job_secret_set,
      title: "Job secret",
      good: "Set in Vercel and the database.",
      bad: "CRON_SECRET is missing from Vercel or the database, so daily jobs can't run.",
    },
    {
      ok: hoursSince(daily?.at) < 26,
      title: "Daily job",
      good: `Last ran ${daily ? timeAgo(daily.at) : ""}: ${daily?.detail ?? ""}. This also keeps the free database from being paused.`,
      bad: daily ? `Last ran ${timeAgo(daily.at)}. It should run every morning at 08:00. Check Vercel → Cron Jobs.` : "Hasn't run yet. It runs every morning at 08:00 Ulaanbaatar time after the next deploy.",
    },
    {
      ok: hoursSince(backup?.at) < 26,
      title: "Nightly backup",
      good: `Last backup ${backup ? timeAgo(backup.at) : ""}${backup?.detail ? ` (${backup.detail})` : ""}. Copies are kept for 30 days, encrypted.`,
      bad: backup ? `Last backup was ${timeAgo(backup.at)}. Check GitHub → Actions → Nightly backup.` : "No backup yet. Add the SUPABASE_DB_URL and BACKUP_PASSPHRASE secrets in GitHub (see docs/OPERATIONS.md).",
    },
    {
      ok: h.unsent_emails === 0 || !emailConfigured(),
      title: "Email queue",
      good: "Nothing stuck.",
      bad: `${h.unsent_emails} notification email${h.unsent_emails === 1 ? "" : "s"} waiting. They retry automatically; if this stays high, send a test email below.`,
    },
    {
      ok: h.errors_24h === 0,
      title: "Errors",
      good: "No errors in the last 24 hours.",
      bad: `${h.errors_24h} error${h.errors_24h === 1 ? "" : "s"} in the last 24 hours. See the list below.`,
    },
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy">
        <ChevronLeft className="size-4" />
        Content & users
      </Link>
      <div className="mt-4">
        <PageHeader title="Site health" description="Is everything working? Green means yes. Each amber item says what to do." />
      </div>

      <div className="space-y-6">
        <WaitingSignups hideWhenEmpty />
        <Card>
          <ul className="divide-y divide-line">
            {checks.map((c) => (
              <li key={c.title} className="flex gap-3 px-5 py-4">
                {c.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-amber-600" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{c.title}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{c.ok ? c.good : c.bad}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-5 py-4">
            <TestEmailButton />
          </div>
        </Card>

        <Card>
          <CardHeader title={`Recent errors (${errors?.length ?? 0})`} description="Logged automatically from the server and from browsers." action={errors?.length ? <ClearErrorsButton /> : undefined} />
          {errors?.length ? (
            <ul className="divide-y divide-line">
              {errors.map((e) => (
                <li key={e.id} className="px-5 py-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Badge tone={e.source === "server" ? "rose" : "amber"}>{e.source === "server" ? "Server" : "Browser"}</Badge>
                    <span className="truncate font-mono">{e.path ?? "—"}</span>
                    <span className="ml-auto shrink-0">{formatDateTime(e.created_at)}</span>
                  </div>
                  <p className="mt-1 break-words text-sm">{e.message}</p>
                  {e.detail && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-slate-500">Details</summary>
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-[11px] text-slate-600">{e.detail}</pre>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-slate-500">No errors logged.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
