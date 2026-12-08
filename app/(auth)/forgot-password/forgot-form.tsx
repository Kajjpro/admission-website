"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input, Label } from "@/components/ui";

function friendly(message: string) {
  if (/rate|seconds|limit/i.test(message)) return "Too many emails were sent just now. Wait a minute and try again.";
  if (/expired|invalid|otp|token/i.test(message)) return "That code is wrong or has expired. Check the newest email, or send a new code.";
  return message;
}

/**
 * Reset by code: the email carries a code the person types here, so it works
 * whichever device opens the email. The email's button still works too.
 */
export function ForgotForm() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendCode(address: string) {
    setPending(true);
    setError(null);
    setNotice(null);
    const { error } = await createClient().auth.resetPasswordForEmail(address, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setPending(false);
    if (error) return setError(friendly(error.message));
    setEmail(address);
    setNotice(`We sent a code to ${address}. Check your spam folder if it hasn't arrived in a minute.`);
  }

  async function onSend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await sendCode(String(new FormData(e.currentTarget).get("email")).trim());
  }

  async function onReset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email) return;
    const form = new FormData(e.currentTarget);
    const token = String(form.get("code")).replace(/\s/g, "");
    const password = String(form.get("password"));
    if (password !== String(form.get("confirm"))) return setError("The two passwords don't match.");
    setPending(true);
    setError(null);
    const supabase = createClient();
    const verified = await supabase.auth.verifyOtp({ email, token, type: "recovery" });
    if (verified.error) {
      setPending(false);
      return setError(friendly(verified.error.message));
    }
    const { error } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (error) return setError(error.message);
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">Set or reset your password</h1>
      <p className="mt-1 text-sm text-slate-500">
        We'll email you a code. Counsellors whose account was made for them use this to choose their first password.
      </p>

      {!email ? (
        <form onSubmit={onSend} className="mt-6 space-y-4">
          <div>
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Button type="submit" className="w-full" disabled={pending}>{pending ? "Sending…" : "Email me a code"}</Button>
        </form>
      ) : (
        <form onSubmit={onReset} className="mt-6 space-y-4">
          {notice && <p className="rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
          <div>
            <Label htmlFor="code">Code from the email</Label>
            <Input
              id="code"
              name="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,12}"
              placeholder="123456"
              className="tracking-widest"
            />
          </div>
          <div>
            <Label htmlFor="password">New password</Label>
            <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
          </div>
          <div>
            <Label htmlFor="confirm">Repeat it</Label>
            <Input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <Button type="submit" className="w-full" disabled={pending}>{pending ? "Saving…" : "Save password and sign in"}</Button>
          <p className="text-sm text-slate-500">
            No email?{" "}
            <button type="button" className="font-medium text-accent" disabled={pending} onClick={() => sendCode(email)}>
              Send a new code
            </button>{" "}
            or{" "}
            <button type="button" className="font-medium text-accent" onClick={() => { setEmail(null); setError(null); }}>
              use a different email
            </button>
            .
          </p>
        </form>
      )}

      <p className="mt-6 text-sm text-slate-500">
        <Link href="/login" className="font-medium text-accent">Back to sign in</Link>
      </p>
    </>
  );
}
