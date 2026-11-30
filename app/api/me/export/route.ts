import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Everything stored about the signed-in person, as one JSON file.
const TABLES: [table: string, column: string][] = [
  ["profiles", "id"],
  ["activities", "user_id"],
  ["honors", "user_id"],
  ["test_scores", "user_id"],
  ["study_logs", "user_id"],
  ["user_essays", "user_id"],
  ["essay_feedback", "author_id"],
  ["recommenders", "user_id"],
  ["brag_sheets", "user_id"],
  ["user_universities", "user_id"],
  ["user_task_progress", "user_id"],
  ["guide_progress", "user_id"],
  ["sat_attempts", "user_id"],
  ["sat_reviews", "user_id"],
  ["official_practice_logs", "user_id"],
  ["tutor_messages", "user_id"],
  ["profile_reviews", "student_id"],
  ["counselor_tasks", "student_id"],
  ["counselor_letters", "student_id"],
  ["meetings", "student_id"],
  ["comments", "author_id"],
  ["notifications", "user_id"],
];

export async function GET() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const entries = await Promise.all(
    TABLES.map(async ([table, column]) => {
      const { data } = await supabase.from(table).select("*").eq(column, userId).limit(5000);
      return [table, data ?? []] as const;
    }),
  );
  const essayIds = (entries.find(([t]) => t === "user_essays")?.[1] ?? []).map((e) => (e as { id: string }).id);
  const { data: submissions } = essayIds.length ? await supabase.from("essay_submissions").select("*").in("essay_id", essayIds) : { data: [] };

  const body = JSON.stringify({ exported_at: new Date().toISOString(), ...Object.fromEntries(entries), essay_submissions: submissions ?? [] }, null, 2);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
