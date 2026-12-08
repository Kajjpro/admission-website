import type { Metadata } from "next";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deleted?: string; link?: string }> }) {
  const { deleted, link } = await searchParams;
  return (
    <>
      {deleted && (
        <p className="mb-6 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Your account and data have been deleted.
        </p>
      )}
      {link === "expired" && (
        <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          That email link has expired or was already used. Sign in, or ask for a new link.
        </p>
      )}
      <AuthForm mode="login" />
    </>
  );
}
