import Link from "next/link";
import { Download, LogOut, ShieldCheck } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { signOut } from "@/app/actions/profile";
import { Card, CardHeader, PageHeader, buttonClass } from "@/components/ui";
import { DeleteAccount, EmailToggle } from "./settings-client";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const profile = await requireProfile();
  const student = profile.role === "student";

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" description="Your account, the emails you get, and your data." />

      <div className="space-y-6">
        <Card>
          <CardHeader title="Account" />
          <dl className="divide-y divide-line text-sm">
            {[
              ["Name", profile.full_name ?? "—"],
              ["Email", profile.email ?? "—"],
              ["Role", profile.role === "counselor" ? "Counsellor" : profile.role === "admin" ? "Admin" : "Student"],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-4 px-5 py-3">
                <dt className="w-24 shrink-0 text-slate-500">{k}</dt>
                <dd className="min-w-0 truncate">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
            {student && <Link href="/profile" className={buttonClass("secondary", "sm")}>Edit name and school</Link>}
            <Link href="/forgot-password" className={buttonClass("ghost", "sm")}>Change password</Link>
            <form action={signOut} className="ml-auto">
              <button type="submit" className={buttonClass("ghost", "sm")}>
                <LogOut className="size-3.5" />
                Sign out
              </button>
            </form>
          </div>
        </Card>

        <Card>
          <CardHeader title="Emails" description={`Sent to ${profile.email ?? "your account email"}. The bell at the top always shows everything, whatever you pick here.`} />
          <div className="divide-y divide-line">
            <EmailToggle
              field="email_updates"
              initial={profile.email_updates}
              title="When something happens"
              detail={student ? "Feedback on your essays and profile, new tasks, your letter, meeting bookings and reminders." : "Essays and profiles sent to you, letter requests, replies, bookings and reminders."}
            />
            <EmailToggle
              field="email_digest"
              initial={profile.email_digest}
              title="Weekly summary on Mondays"
              detail={student ? "Open tasks, deadlines in the next 30 days, your next meeting and practice." : "What's waiting for you, students who've gone quiet, and deadlines in the next two weeks."}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Your data" description="You can take a copy of your data, or remove it, at any time." />
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Download my data</p>
                <p className="text-xs text-slate-500">Everything stored about you, as one file (JSON).</p>
              </div>
              <a href="/api/me/export" className={buttonClass("secondary", "sm")}>
                <Download className="size-3.5" />
                Download
              </a>
            </div>
            {student ? (
              <DeleteAccount />
            ) : (
              <p className="text-xs text-slate-500">Staff accounts are removed by an admin, so letters and notes you wrote aren't lost by accident.</p>
            )}
          </div>
        </Card>

        <Link href="/privacy" className="flex items-center gap-2 text-sm text-slate-500 hover:text-navy">
          <ShieldCheck className="size-4" />
          How we look after your information
        </Link>
      </div>
    </div>
  );
}
