import Link from "next/link";
import { FileText } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, buttonClass } from "@/components/ui";
import { BRAG_QUESTIONS } from "@/lib/brag-sheet";
import type { CounselorLetter, Recommender, Teacher } from "@/lib/types";
import { getThread } from "@/lib/comments";
import { Discussion } from "@/components/discussion/discussion";
import { CounselorLetterCard } from "./counselor-letter";
import { BragSheet } from "./brag-sheet";
import { RecommenderTracker } from "./recommender-tracker";

export const metadata = { title: "Recommendations" };

export default async function RecommendersPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [{ data: recs }, { data: sheet }, { data: teachers }, { data: letter }, { data: counselors }] = await Promise.all([
    supabase.from("recommenders").select("*").eq("user_id", profile.id).order("created_at"),
    supabase.from("brag_sheets").select("answers").eq("user_id", profile.id).maybeSingle(),
    supabase.from("teachers").select("id, full_name, email, subject").order("full_name"),
    supabase.from("counselor_letters").select("*").eq("student_id", profile.id).maybeSingle(),
    supabase.from("profiles").select("id, full_name, email").in("role", ["counselor", "admin"]).order("full_name"),
  ]);
  const answers = (sheet?.answers ?? {}) as Record<string, string>;
  const writer = (counselors ?? []).find((c) => c.id === letter?.counselor_id);
  const thread = letter ? await getThread(supabase, "letter", letter.id) : [];

  return (
    <>
      <PageHeader
        title="Recommendations"
        description="Fill in your brag sheet, then ask your counsellor for a recommendation. They write it with your brag sheet, activities, honours and university list in front of them."
        action={
          <Link href="/recommenders/brag-sheet" className={buttonClass("secondary")}>
            <FileText className="size-4" />
            Preview brag sheet
          </Link>
        }
      />
      <div className="mb-6">
        <CounselorLetterCard
          letter={(letter ?? null) as CounselorLetter | null}
          counselorName={writer ? writer.full_name ?? writer.email : null}
          counselors={(counselors ?? []).filter((c) => c.id !== profile.id)}
          defaultCounselorId={profile.assigned_counselor_id}
          bragAnswered={BRAG_QUESTIONS.filter((q) => answers[q.id]?.trim()).length}
          bragTotal={BRAG_QUESTIONS.length}
        />
        {letter && (
          <Discussion
            className="mt-4"
            topic="letter"
            topicId={letter.id}
            comments={thread}
            meId={profile.id}
            title={`Messages with ${writer?.full_name ?? "your counsellor"}`}
            description="If your counsellor needs more about you for the letter, their question shows up here and you get an email. You can add something you forgot, too."
            placeholder="Add a detail you'd like your counsellor to know"
            emptyText="No messages yet."
          />
        )}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <RecommenderTracker recommenders={(recs ?? []) as Recommender[]} teachers={(teachers ?? []) as Teacher[]} studentName={profile.full_name ?? ""} />
        <BragSheet initial={answers} />
      </div>
    </>
  );
}
