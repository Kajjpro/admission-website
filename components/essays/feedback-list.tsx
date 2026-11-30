"use client";

import { useState, useTransition } from "react";
import { Check, CornerDownRight, MessageCircle, RotateCcw } from "lucide-react";
import { addFeedback, setFeedbackResolved } from "@/app/actions/essays";
import { Button, Textarea } from "@/components/ui";
import { cn, formatDateTime } from "@/lib/utils";
import type { Feedback } from "@/lib/types";

/** Comments on an essay, each with its own replies underneath. */
export function FeedbackList({ items, essayId }: { items: Feedback[]; essayId: string }) {
  const [pending, start] = useTransition();
  const top = items.filter((f) => !f.parent_id);
  const replies = (id: string) => items.filter((f) => f.parent_id === id);
  if (!top.length) return <p className="text-sm text-slate-500">No comments yet.</p>;

  return (
    <ul className={cn("space-y-3", pending && "opacity-70")}>
      {top.map((f) => (
        <li key={f.id} className={cn("rounded-md border border-line bg-white p-3", f.is_resolved && "bg-slate-50 opacity-70")}>
          <CommentBody f={f} />
          {replies(f.id).length > 0 && (
            <ul className="mt-3 space-y-2 border-l-2 border-line pl-3">
              {replies(f.id).map((r) => (
                <li key={r.id}>
                  <CommentBody f={r} small />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <ReplyBox essayId={essayId} parentId={f.id} />
            <button
              onClick={() => start(async () => void (await setFeedbackResolved(f.id, essayId, !f.is_resolved)))}
              className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-navy"
            >
              {f.is_resolved ? <RotateCcw className="size-3" /> : <Check className="size-3" />}
              {f.is_resolved ? "Reopen" : "Mark resolved"}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CommentBody({ f, small = false }: { f: Feedback; small?: boolean }) {
  return (
    <>
      <div className="flex items-center gap-2 text-xs">
        {small && <CornerDownRight className="size-3 text-slate-400" />}
        <span className="font-medium">{f.author?.full_name ?? "Unknown"}</span>
        {f.author && f.author.role !== "student" && <span className="text-slate-400">Counsellor</span>}
        {f.paragraph_index !== null && <span className="rounded bg-slate-100 px-1 font-medium text-slate-600">¶{f.paragraph_index + 1}</span>}
        <span className="ml-auto text-slate-400">{formatDateTime(f.created_at)}</span>
      </div>
      {f.excerpt_quote && (
        <blockquote className="mt-2 border-l-2 border-amber-300 pl-2 font-serif text-sm italic text-slate-600">{f.excerpt_quote}</blockquote>
      )}
      <p className={cn("mt-1.5 whitespace-pre-wrap leading-relaxed", small ? "text-[13px]" : "text-sm")}>{f.comment}</p>
    </>
  );
}

function ReplyBox({ essayId, parentId }: { essayId: string; parentId: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
        <MessageCircle className="size-3" />
        Reply
      </button>
    );
  }
  return (
    <form
      className="w-full space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await addFeedback({ essayId, comment: text, parentId });
          if (res?.error) setError(res.error);
          else {
            setText("");
            setOpen(false);
          }
        });
      }}
    >
      <Textarea autoFocus rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply" />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={pending || !text.trim()}>{pending ? "Sending…" : "Reply"}</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        {error && <span className="text-xs text-rose-600">{error}</span>}
      </div>
    </form>
  );
}
