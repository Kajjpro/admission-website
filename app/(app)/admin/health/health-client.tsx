"use client";

import { useState, useTransition } from "react";
import { Mail, Trash2 } from "lucide-react";
import { clearErrors, sendTestEmail } from "@/app/actions/health";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

export function TestEmailButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => {
        const res = await sendTestEmail();
        setMsg("error" in res && res.error ? { ok: false, text: res.error } : { ok: true, text: (res as { ok: string }).ok });
      })}>
        <Mail className="size-3.5" />
        {pending ? "Sending…" : "Send me a test email"}
      </Button>
      {msg && <span className={cn("text-xs", msg.ok ? "text-emerald-700" : "text-rose-600")}>{msg.text}</span>}
    </div>
  );
}

export function ClearErrorsButton() {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => confirm("Clear the error log?") && start(async () => clearErrors())}>
      <Trash2 className="size-3.5" />
      Clear
    </Button>
  );
}
