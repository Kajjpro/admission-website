"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, CalendarDays, CheckCheck, ClipboardList, FileText, IdCard, Mail, MessageCircle, PenLine, Settings, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { cn, timeAgo } from "@/lib/utils";
import type { AppNotification } from "@/lib/types";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  essay_submitted: PenLine,
  essay_reviewed: PenLine,
  essay_comment: MessageCircle,
  essay_reply: MessageCircle,
  essay_meeting: CalendarDays,
  profile_submitted: IdCard,
  profile_reviewed: IdCard,
  task: ClipboardList,
  letter_requested: Mail,
  letter_done: FileText,
  comment: MessageCircle,
  meeting_booked: CalendarDays,
  meeting_cancelled: CalendarDays,
  site_error: AlertTriangle,
  signup: UserPlus,
};

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const supabase = useRef(createClient()).current;
  const unread = items.filter((n) => !n.read_at).length;

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("notifications")
      .select("id, kind, title, body, href, read_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (data) setItems(data as AppNotification[]);
    setLoaded(true);
  }, [supabase, userId]);

  useEffect(() => {
    load();
    // Live updates when something new arrives; a slow poll and refocus cover dropped connections.
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => load())
      .subscribe();
    const timer = setInterval(load, 120_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      supabase.removeChannel(channel);
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load, supabase, userId]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function markRead(ids: string[] | null) {
    const now = new Date().toISOString();
    setItems((list) => list.map((n) => (ids === null || ids.includes(n.id) ? { ...n, read_at: n.read_at ?? now } : n)));
    await supabase.rpc("mark_notifications_read", { ids });
  }

  function openItem(n: AppNotification) {
    setOpen(false);
    if (!n.read_at) markRead([n.id]);
    if (n.href) router.push(n.href);
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative grid size-8 place-items-center rounded-md border border-line bg-white text-slate-500 hover:text-navy"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-40 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-line bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && (
              <button onClick={() => markRead(null)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                <CheckCheck className="size-3.5" />
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
            {items.map((n) => {
              const Icon = ICONS[n.kind] ?? Bell;
              return (
                <li key={n.id}>
                  <button onClick={() => openItem(n)} className={cn("flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50", !n.read_at && "bg-accent-soft/40")}>
                    <Icon className={cn("mt-0.5 size-4 shrink-0", n.kind === "site_error" ? "text-rose-600" : "text-slate-400")} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm leading-snug", !n.read_at ? "font-medium text-navy" : "text-slate-600")}>{n.title}</span>
                      {n.body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">{n.body}</span>}
                      <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(n.created_at)}</span>
                    </span>
                    {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
            {loaded && !items.length && (
              <li className="px-4 py-10 text-center">
                <p className="text-sm font-medium">You're all caught up</p>
                <p className="mt-1 text-xs text-slate-500">Feedback, tasks, letters and meetings show up here.</p>
              </li>
            )}
          </ul>
          <Link href="/settings" onClick={() => setOpen(false)} className="flex items-center gap-1.5 border-t border-line px-4 py-2.5 text-xs text-slate-500 hover:text-navy">
            <Settings className="size-3.5" />
            Email settings
          </Link>
        </div>
      )}
    </div>
  );
}
