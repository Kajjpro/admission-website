import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Links in Supabase emails land here (see docs/email-templates). Unlike
 * /auth/callback, this works on any device: it doesn't need the browser that
 * asked for the email.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next");
  const fallback = type === "recovery" ? "/reset-password" : "/onboarding";
  // Only same-site paths, so the link can't bounce people to another site.
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}${target}`);
  }

  return NextResponse.redirect(type === "recovery" ? `${origin}/forgot-password?expired=1` : `${origin}/login?link=expired`);
}
