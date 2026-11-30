import Link from "next/link";
import { GraduationCap } from "lucide-react";

export const metadata = { title: "Privacy" };

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: "What we keep",
    body: (
      <ul>
        <li>Your account: name, email and grade.</li>
        <li>Your application: school, grades, activities, honours, test scores, essays, brag sheet answers and university list.</li>
        <li>Your practice: SAT questions you answered and practice you logged.</li>
        <li>Working together: feedback, replies, tasks, meeting bookings, recommendation requests and notifications.</li>
        <li>Technical error reports, so problems can be fixed. These hold the page address and the error, not what you wrote.</li>
      </ul>
    ),
  },
  {
    title: "Who can see it",
    body: (
      <ul>
        <li><b>You</b> see everything about yourself.</li>
        <li><b>Your counsellor</b> sees your profile and progress. Essays are shared only when you send them, and nothing you're still drafting is shared.</li>
        <li><b>Another counsellor</b> sees only what you send them, such as an essay or a letter request.</li>
        <li><b>Teachers</b> see your brag sheet only through a private link you choose to send, and you can switch the link off.</li>
        <li><b>Recommendation letters</b> are confidential: you see the progress, not the text, as universities expect.</li>
        <li>Counsellors can keep short private notes to help them support you.</li>
        <li>The school's site admins can see everything, so they can run the site and fix problems.</li>
      </ul>
    ),
  },
  {
    title: "Where it's stored",
    body: (
      <p>
        The database is hosted by Supabase and the website by Vercel, both in Singapore. Emails are sent from the school's email account. Questions you type to the AI tutor are sent to Google Gemini to get an answer, so don't put personal details in tutor chats.
      </p>
    ),
  },
  {
    title: "What we never do",
    body: <p>We don't sell your information, show ads, or share it with universities or anyone else. You send your applications yourself.</p>,
  },
  {
    title: "Your choices",
    body: (
      <ul>
        <li>Choose which emails you get, or turn them off, in <Link href="/settings">Settings</Link>.</li>
        <li>Download a copy of your data at any time from Settings.</li>
        <li>Delete your account from Settings. Everything is removed straight away and can't be recovered.</li>
        <li>Parents and guardians of students under 18 can ask the counselling office to see or delete their child's data.</li>
      </ul>
    ),
  },
  {
    title: "Questions",
    body: <p>Ask your counsellor or the school's counselling office.</p>,
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-md bg-navy text-white">
            <GraduationCap className="size-4" />
          </span>
          <span className="text-sm font-semibold">Admissions Prep</span>
        </Link>
        <h1 className="mt-10 font-serif text-3xl font-medium">How we look after your information</h1>
        <p className="mt-2 text-sm text-slate-500">Plain language, no small print. Updated 28 November 2026.</p>
        <div className="mt-8 space-y-4">
          {SECTIONS.map((s) => (
            <section key={s.title} className="rounded-lg border border-line bg-white p-5">
              <h2 className="text-sm font-semibold">{s.title}</h2>
              <div className="mt-2 text-sm leading-relaxed text-slate-700 [&_a]:font-medium [&_a]:text-accent [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">{s.body}</div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
