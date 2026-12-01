"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { emailConfigured, sendEmail } from "@/lib/email";

export async function sendTestEmail() {
  const me = await requireAdmin();
  if (!emailConfigured()) return { error: "Email isn't set up yet. Add the SMTP settings in Vercel first." };
  if (!me.email) return { error: "Your account has no email address." };
  const ok = await sendEmail({
    to: me.email,
    subject: "Test email from Admissions Prep",
    lines: ["Email is working", "If you can read this, students and counsellors will get their notifications, reminders and weekly summaries."],
    button: { label: "Open site health", href: "/admin/health" },
  });
  return ok ? { ok: `Sent to ${me.email}. Check your inbox (and spam, the first time).` } : { error: "Sending failed. Check the SMTP settings and the app password." };
}

export async function clearErrors() {
  await requireAdmin();
  const supabase = await createClient();
  await supabase.from("error_events").delete().lt("created_at", new Date(Date.now() + 60_000).toISOString());
  revalidatePath("/admin/health");
}

export async function confirmSignup(userId: string) {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_confirm_user", { target: userId });
  if (error) return { error: error.message };
  revalidatePath("/admin/health");
  revalidatePath("/admin");
}
