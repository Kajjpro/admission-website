import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  // Only same-site paths, so the link can't bounce people to another site.
  const target = next && next.startsWith("/") && !next.startsWith("//") ? next : "/onboarding";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${target}`);
  }

  return NextResponse.redirect(
    target === "/reset-password" ? `${origin}/forgot-password?expired=1` : `${origin}/login?link=expired`,
  );
}
