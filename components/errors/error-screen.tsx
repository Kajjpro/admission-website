"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { reportClientError } from "@/app/actions/errors";

export function ErrorScreen({ error: thrown, retry }: { error: unknown; retry: () => void }) {
  const error = (thrown instanceof Error ? thrown : new Error(String(thrown))) as Error & { digest?: string };
  useEffect(() => {
    // Server errors are already logged by instrumentation; only report what broke in the browser.
    if (!error.digest) {
      reportClientError({ message: error.message, path: window.location.pathname, stack: error.stack }).catch(() => {});
    }
  }, [thrown]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      <p className="text-sm font-semibold text-rose-600">Something went wrong</p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight">This page didn't load properly</h1>
      <p className="mt-2 text-sm text-slate-500">
        It's been reported automatically, so you don't need to tell anyone. Try again. If it keeps happening, go back to your dashboard.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <button onClick={() => retry()} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-navy px-3.5 text-sm font-medium text-white hover:bg-slate-800">
          <RotateCcw className="size-4" />
          Try again
        </button>
        <Link href="/dashboard" className="inline-flex h-9 items-center rounded-md border border-line bg-white px-3.5 text-sm font-medium text-navy hover:bg-slate-50">
          Dashboard
        </Link>
      </div>
      {error.digest && <p className="mt-6 text-xs text-slate-400">Reference: {error.digest}</p>}
    </div>
  );
}
