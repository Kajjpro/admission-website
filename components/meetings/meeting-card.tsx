"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarPlus, MapPin, X } from "lucide-react";
import { cancelMeeting } from "@/app/actions/meetings";
import { Badge, Button, Input } from "@/components/ui";
import { googleCalendarUrl, relativeDay, timeLabel } from "@/lib/meetings";
import { cn } from "@/lib/utils";
import type { Meeting } from "@/lib/types";

export function MeetingCard({
  meeting: m,
  withName,
  withHref,
  calendarTitle,
  past = false,
}: {
  meeting: Meeting;
  withName: string;
  withHref?: string;
  calendarTitle: string;
  past?: boolean;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cancelled = m.status === "cancelled";

  return (
    <li className={cn("px-5 py-4", (cancelled || past) && "opacity-60")}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-16 shrink-0 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{relativeDay(m.starts_at)}</p>
          <p className="text-base font-semibold tabular-nums">{timeLabel(m.starts_at)}</p>
          <p className="text-[11px] text-slate-400 tabular-nums">to {timeLabel(m.ends_at)}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {withHref ? <Link href={withHref} className="hover:underline">{withName}</Link> : withName}
            {cancelled && <Badge tone="rose" className="ml-2">Cancelled</Badge>}
          </p>
          {m.topic && <p className="mt-0.5 text-sm text-slate-600">{m.topic}</p>}
          {m.location && (
            <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
              <MapPin className="size-3" />
              {m.location}
            </p>
          )}
          {cancelled && m.cancel_reason && <p className="mt-1 text-xs text-slate-500">Reason: {m.cancel_reason}</p>}
        </div>
        {!cancelled && !past && !cancelling && (
          <div className="flex shrink-0 gap-1">
            <a href={googleCalendarUrl(m, calendarTitle)} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-navy" title="Add to Google Calendar">
              <CalendarPlus className="size-3.5" />
              <span className="hidden sm:inline">Add to calendar</span>
            </a>
            <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>Cancel</Button>
          </div>
        )}
      </div>
      {cancelling && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-slate-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await cancelMeeting(m.id, reason);
              if (res?.error) setError(res.error);
              else setCancelling(false);
            });
          }}
        >
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional), e.g. I'm sick" className="min-w-0 flex-1 bg-white" maxLength={300} />
          <Button type="submit" size="sm" variant="danger" disabled={pending}>{pending ? "Cancelling…" : "Cancel meeting"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setCancelling(false)} aria-label="Keep the meeting">
            <X className="size-3.5" />
            Keep it
          </Button>
          {error && <p className="w-full text-xs text-rose-600">{error}</p>}
          <p className="w-full text-[11px] text-slate-500">{withName} will be told by email.</p>
        </form>
      )}
    </li>
  );
}
