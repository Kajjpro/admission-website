"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send, Trash2 } from "lucide-react";
import { addComment, deleteComment } from "@/app/actions/comments";
import { Button, Card, CardHeader, Textarea } from "@/components/ui";
import { cn, initials, timeAgo } from "@/lib/utils";
import type { CommentTopic, ThreadComment } from "@/lib/types";

export function Discussion({
  topic,
  topicId,
  comments,
  meId,
  title,
  description,
  placeholder,
  emptyText,
  closedText,
  className,
}: {
  topic: CommentTopic;
  topicId: string;
  comments: ThreadComment[];
  meId: string;
  title: string;
  description?: string;
  placeholder: string;
  emptyText: string;
  /** When set, replying is turned off and this explains why. */
  closedText?: string;
  className?: string;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [sending, setSending] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [comments.length, sending]);

  function send() {
    const body = text.trim();
    if (!body) return;
    setSending(body);
    setText("");
    start(async () => {
      const res = await addComment(topic, topicId, body);
      if (res?.error) {
        setError(res.error);
        setText(body);
      } else setError(null);
      setSending(null);
      router.refresh();
    });
  }

  return (
    <Card className={className}>
      <CardHeader title={title} description={description} />
      <ul ref={listRef} className="max-h-96 space-y-3 overflow-y-auto px-5 py-4">
        {comments.map((c) => {
          const mine = c.author_id === meId;
          const staff = c.author?.role && c.author.role !== "student";
          return (
            <li key={c.id} className={cn("group flex gap-2.5", mine && "flex-row-reverse")}>
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold", staff ? "bg-navy text-white" : "bg-slate-100 text-slate-700")}>
                {initials(c.author?.full_name)}
              </span>
              <div className={cn("min-w-0 max-w-[85%]", mine && "text-right")}>
                <div className={cn("inline-block rounded-lg px-3 py-2 text-left text-sm leading-relaxed", mine ? "bg-accent-soft text-navy" : "bg-slate-50 text-slate-800")}>
                  <p className="whitespace-pre-wrap break-words">{c.body}</p>
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400" style={{ justifyContent: mine ? "flex-end" : "flex-start" }}>
                  {mine ? "You" : c.author?.full_name ?? "Someone"}
                  {staff && !mine && " · Counsellor"} · {timeAgo(c.created_at)}
                  {mine && (
                    <button
                      onClick={() => confirm("Delete this message?") && start(async () => { await deleteComment(c.id, topic, topicId); router.refresh(); })}
                      className="opacity-0 transition-opacity hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                      aria-label="Delete message"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </p>
              </div>
            </li>
          );
        })}
        {sending && (
          <li className="flex flex-row-reverse gap-2.5 opacity-60">
            <span className="size-7 shrink-0" />
            <div className="inline-block max-w-[85%] rounded-lg bg-accent-soft px-3 py-2 text-sm">{sending}</div>
          </li>
        )}
        {!comments.length && !sending && <li className="py-2 text-sm text-slate-500">{emptyText}</li>}
      </ul>
      {closedText ? (
        <p className="border-t border-line px-5 py-3 text-xs text-slate-500">{closedText}</p>
      ) : (
        <div className="border-t border-line p-4">
          <Textarea
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                send();
              }
            }}
            placeholder={placeholder}
            maxLength={4000}
          />
          <div className="mt-2 flex items-center gap-2">
            {error && <span className="text-xs text-rose-600">{error}</span>}
            <span className="ml-auto hidden text-[11px] text-slate-400 sm:inline">Ctrl + Enter to send</span>
            <Button size="sm" onClick={send} disabled={pending || !text.trim()}>
              <Send className="size-3.5" />
              Send
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
