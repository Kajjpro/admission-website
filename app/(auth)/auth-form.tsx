"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input, Label } from "@/components/ui";

export function AuthForm(props: { mode: "login" | "signup" }) {
  return (
    <Suspense>
      <Form {...props} />
    </Suspense>
  );
}

function Form({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Set when the account exists but its email address hasn't been confirmed yet.
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [resend, setResend] = useState<"idle" | "sending" | "sent" | string>("idle");

  async function resendEmail() {
    if (!unconfirmed) return;
    setResend("sending");
    const { error } = await createClient().auth.resend({
      type: "signup",
      email: unconfirmed,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setResend(error ? (/rate|seconds|limit/i.test(error.message) ? "Too many emails were sent just now. Wait a few minutes and try again." : error.message) : "sent");
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const supabase = createClient();
    setPending(true);
    setError(null);
    setNotice(null);
    setUnconfirmed(null);
    setResend("idle");

    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setPending(false);
        if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) {
          setUnconfirmed(email);
          return;
        }
        setError(error.code === "invalid_credentials" ? "That email and password don't match. Check for typos, or use Forgot password." : error.message);
        return;
      }
      router.replace(params.get("next") ?? "/dashboard");
      router.refresh();
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: String(form.get("full_name")) },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setPending(false);
    if (error) {
      return setError(
        /rate|limit/i.test(error.message)
          ? "A lot of people signed up just now and the confirmation email couldn't be sent. Wait a few minutes and try again, or ask your counsellor to set up your account."
          : error.message,
      );
    }
    if (data.session) {
      router.replace("/onboarding");
      router.refresh();
    } else if (data.user && !data.user.identities?.length) {
      // Supabase answers this way when the email already has an account.
      setError("That email already has an account. Sign in instead, or use Forgot password.");
    } else {
      setUnconfirmed(email);
    }
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">
        {mode === "login" ? "Sign in" : "Create your account"}
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        {mode === "login" ? "Welcome back." : "Students get a plan for grades 9–12 from day one."}
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {mode === "signup" && (
          <div>
            <Label htmlFor="full_name">Full name</Label>
            <Input id="full_name" name="full_name" required autoComplete="name" />
          </div>
        )}
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <Label htmlFor="password">Password</Label>
            {mode === "login" && <Link href="/forgot-password" className="text-xs text-accent">Forgot password?</Link>}
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        {notice && <p className="text-sm text-emerald-700">{notice}</p>}
        {unconfirmed && (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-medium">{mode === "signup" ? "Almost done: confirm your email" : "Confirm your email first"}</p>
            <p>
              We sent a confirmation link to <b>{unconfirmed}</b>. Open it, then sign in here. It can take a few minutes. Check your <b>Spam</b> and <b>Promotions</b> folders too.
            </p>
            <p>
              No email?{" "}
              {resend === "sent" ? (
                <span className="font-medium">Sent again. Check your inbox and spam.</span>
              ) : (
                <button type="button" onClick={resendEmail} disabled={resend === "sending"} className="font-medium text-accent underline underline-offset-2">
                  {resend === "sending" ? "Sending…" : "Send it again"}
                </button>
              )}{" "}
              or ask your counsellor to confirm your account for you.
            </p>
            {resend !== "idle" && resend !== "sending" && resend !== "sent" && <p className="text-rose-700">{resend}</p>}
          </div>
        )}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-slate-500">
        {mode === "login" ? (
          <>
            New here? <Link href="/signup" className="font-medium text-accent">Create an account</Link>
          </>
        ) : (
          <>
            Already have an account? <Link href="/login" className="font-medium text-accent">Sign in</Link>
          </>
        )}
      </p>
    </>
  );
}
