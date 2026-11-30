"use server";

import { createClient } from "@/lib/supabase/server";
import { queueEmails } from "@/lib/jobs";

/** Called by the error screen when something breaks in the browser. */
export async function reportClientError(input: { message: string; digest?: string; path?: string; stack?: string }) {
  const supabase = await createClient();
  await supabase.rpc("report_error", {
    source: "client",
    message: String(input.message ?? "Unknown error").slice(0, 1000),
    path: input.path?.slice(0, 300) ?? null,
    digest: input.digest?.slice(0, 100) ?? null,
    detail: input.stack?.slice(0, 4000) ?? null,
  });
  queueEmails();
}
