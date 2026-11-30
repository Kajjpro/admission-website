import type { Instrumentation } from "next";

/** Every server error is logged to the database, and admins get a bell notification and an email. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const message = err instanceof Error ? err.message : String(err);
  const digest = typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : null;
  // redirect() and notFound() surface here too; they aren't errors.
  if (/NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR/.test(message + (digest ?? ""))) return;
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const { supabaseKey, supabaseUrl } = await import("@/lib/supabase/env");
    const db = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const stack = err instanceof Error ? err.stack?.split("\n").slice(0, 8).join("\n") : undefined;
    await db.rpc("report_error", {
      source: "server",
      message,
      path: request.path,
      digest,
      detail: `${request.method} · ${context.routeType} · ${context.routePath}${stack ? `\n${stack}` : ""}`,
    });
    const { deliverPendingEmails } = await import("@/lib/jobs");
    await deliverPendingEmails();
  } catch {
    // Never let error reporting cause another error.
  }
};
