"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, MapPin } from "lucide-react";
import { bookMeeting } from "@/app/actions/meetings";
import { Button, Card, CardHeader, Label, Select, Textarea } from "@/components/ui";
import { dayLabel, relativeDay, timeLabel, type Slot, type SlotDay } from "@/lib/meetings";
import { cn } from "@/lib/utils";

export function BookingPanel({
  counselors,
  selectedId,
  days,
  assignedId,
  upcomingCount,
}: {
  counselors: { id: string; name: string }[];
  selectedId: string;
  days: SlotDay[];
  assignedId: string | null;
  upcomingCount: number;
}) {
  const router = useRouter();
  const [dayIndex, setDayIndex] = useState(0);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [topic, setTopic] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const day = days[dayIndex];
  const counselor = counselors.find((c) => c.id === selectedId)!;
  const full = upcomingCount >= 3;

  function book() {
    if (!slot) return;
    start(async () => {
      const res = await bookMeeting({ counselorId: selectedId, startsAt: slot.startsAt, endsAt: slot.endsAt, topic });
      if (res?.error) setResult({ ok: false, text: res.error });
      else {
        setResult({ ok: true, text: `Booked for ${dayLabel(slot.startsAt)} at ${timeLabel(slot.startsAt)}. ${counselor.name} has been told.` });
        setSlot(null);
        setTopic("");
      }
      router.refresh();
    });
  }

  return (
    <Card className="h-fit">
      <CardHeader title="Book a meeting" description="Times are Ulaanbaatar time." />
      <div className="space-y-5 p-5">
        {counselors.length > 1 && (
          <div>
            <Label htmlFor="counselor">With</Label>
            <Select id="counselor" value={selectedId} onChange={(e) => { setSlot(null); setDayIndex(0); router.push(`/meetings?with=${e.target.value}`); }}>
              {counselors.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.id === assignedId ? " (your counsellor)" : ""}</option>
              ))}
            </Select>
          </div>
        )}

        {!days.length ? (
          <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-600">{counselor.name} is fully booked for the next two weeks. Check back soon, or message them.</p>
        ) : (
          <>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-600">1. Pick a day</p>
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {days.map((d, i) => (
                  <button
                    key={d.date}
                    onClick={() => { setDayIndex(i); setSlot(null); setResult(null); }}
                    className={cn(
                      "flex w-[4.5rem] shrink-0 flex-col items-center rounded-md border px-2 py-2 text-center transition-colors",
                      i === dayIndex ? "border-navy bg-navy text-white" : "border-line bg-white hover:border-slate-400",
                    )}
                  >
                    <span className="text-[11px] font-medium opacity-80">{relativeDay(d.date) === "Today" || relativeDay(d.date) === "Tomorrow" ? relativeDay(d.date) : dayLabel(d.date, { day: undefined, month: undefined })}</span>
                    <span className="text-base font-semibold tabular-nums">{dayLabel(d.date, { weekday: undefined, month: undefined })}</span>
                    <span className="text-[10px] opacity-70">{d.slots.length} free</span>
                  </button>
                ))}
              </div>
            </div>

            {day && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">2. Pick a time on {dayLabel(day.date, { weekday: "long" })}</p>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                  {day.slots.map((s) => (
                    <button
                      key={s.startsAt}
                      onClick={() => { setSlot(s); setResult(null); }}
                      className={cn(
                        "h-9 rounded-md border text-sm font-medium tabular-nums transition-colors",
                        slot?.startsAt === s.startsAt ? "border-accent bg-accent text-white" : "border-line bg-white hover:border-accent hover:text-accent",
                      )}
                    >
                      {timeLabel(s.startsAt)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <Label htmlFor="topic">3. What would you like to talk about? (optional)</Label>
              <Textarea id="topic" rows={2} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={500} placeholder="e.g. My university list, or the second paragraph of my personal statement" />
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
              {slot ? (
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{dayLabel(slot.startsAt, { weekday: "long" })}, {timeLabel(slot.startsAt)}–{timeLabel(slot.endsAt)}</p>
                  <p className="text-xs text-slate-500">
                    with {counselor.name}
                    {slot.location && (<><MapPin className="mx-1 inline size-3" />{slot.location}</>)}
                  </p>
                </div>
              ) : (
                <p className="min-w-0 flex-1 text-sm text-slate-500">{full ? "You have 3 meetings coming up. Cancel one to book another." : "Pick a time above."}</p>
              )}
              <Button onClick={book} disabled={!slot || pending || full}>
                <CalendarCheck className="size-4" />
                {pending ? "Booking…" : "Book this time"}
              </Button>
            </div>
          </>
        )}
        {result && (
          <p className={cn("rounded-md px-3 py-2 text-sm", result.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700")}>{result.text}</p>
        )}
      </div>
    </Card>
  );
}
