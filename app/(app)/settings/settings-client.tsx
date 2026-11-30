"use client";

import { useState, useTransition } from "react";
import { setEmailPreference, deleteMyAccount } from "@/app/actions/settings";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils";

export function EmailToggle({ field, initial, title, detail }: { field: "email_updates" | "email_digest"; initial: boolean; title: string; detail: string }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<string | null>(null);

  function toggle() {
    const next = !on;
    setOn(next);
    start(async () => {
      const res = await setEmailPreference(field, next);
      if (res?.error) {
        setOn(!next);
        setSaved("Couldn't save. Try again.");
      } else setSaved(next ? "On" : "Off");
      setTimeout(() => setSaved(null), 1800);
    });
  }

  return (
    <label className="flex cursor-pointer items-start gap-4 px-5 py-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs text-slate-500">{detail}</span>
      </span>
      {saved && <span className="pt-0.5 text-xs text-emerald-700">{saved}</span>}
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={toggle}
        disabled={pending}
        className={cn("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-emerald-600" : "bg-slate-300")}
      >
        <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow transition-all", on ? "left-[18px]" : "left-0.5")} />
      </button>
    </label>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Delete my account</p>
          <p className="text-xs text-slate-500">Removes your profile, essays, activities, scores and everything else. This can't be undone.</p>
        </div>
        <Button size="sm" variant="danger" onClick={() => setOpen(true)}>Delete account…</Button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-md border border-rose-200 bg-rose-50 p-4">
      <p className="text-sm font-medium text-rose-900">Delete your account for good?</p>
      <p className="text-xs text-rose-800">
        Your essays, activities, scores, brag sheet, university list and messages are deleted straight away, and your counsellor loses access. Download your data first if you want a copy. Type <b>DELETE</b> to confirm.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await deleteMyAccount(text);
            if (res?.error) setError(res.error);
          });
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="DELETE" className="w-40 bg-white" aria-label="Type DELETE to confirm" />
        <Button type="submit" size="md" className="bg-rose-600 text-white hover:bg-rose-700" disabled={pending || text.trim().toUpperCase() !== "DELETE"}>
          {pending ? "Deleting…" : "Delete my account"}
        </Button>
        <Button variant="ghost" onClick={() => { setOpen(false); setText(""); setError(null); }}>Cancel</Button>
      </form>
      {error && <p className="text-xs text-rose-700">{error}</p>}
    </div>
  );
}
