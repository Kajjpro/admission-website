"use client";

import { useRef, useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { addAvailability, counselorBookMeeting, deleteAvailability } from "@/app/actions/meetings";
import { Button, Card, CardHeader, Input, Label, Select, Textarea } from "@/components/ui";
import { WEEKDAYS, schoolToday, shortTime, slotCount } from "@/lib/meetings";
import { cn } from "@/lib/utils";
import type { Availability } from "@/lib/types";

export function HoursEditor({ hours }: { hours: Availability[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState("15:00");
  const [endTime, setEndTime] = useState("17:00");
  const [slot, setSlot] = useState(30);
  const formRef = useRef<HTMLFormElement>(null);
  const preview = endTime > startTime ? slotCount({ start_time: startTime, end_time: endTime, slot_minutes: slot }) : 0;

  return (
    <Card>
      <CardHeader title="Your weekly hours" description="Students can book any free slot in these hours, up to two weeks ahead." />
      {hours.length > 0 && (
        <ul className={cn("divide-y divide-line", pending && "opacity-60")}>
          {hours.map((h) => (
            <li key={h.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              <span className="w-24 font-medium">{WEEKDAYS[h.weekday]}</span>
              <span className="flex-1 tabular-nums text-slate-600">
                {shortTime(h.start_time)}–{shortTime(h.end_time)}
                <span className="block text-xs text-slate-400">{h.slot_minutes} min slots{h.location ? ` · ${h.location}` : ""}</span>
              </span>
              <button onClick={() => start(async () => void (await deleteAvailability(h.id)))} className="text-slate-400 hover:text-rose-600" aria-label={`Remove ${WEEKDAYS[h.weekday]} hours`}>
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        ref={formRef}
        className="space-y-3 border-t border-line p-5"
        action={(form) =>
          start(async () => {
            days.forEach((d) => form.append("weekday", String(d)));
            const res = await addAvailability(form);
            setError(res?.error ?? null);
          })
        }
      >
        <div>
          <Label>Days</Label>
          <div className="flex flex-wrap gap-1">
            {WEEKDAYS.slice(1).map((d, i) => {
              const n = i + 1;
              const on = days.includes(n);
              return (
                <button
                  type="button"
                  key={d}
                  onClick={() => setDays(on ? days.filter((x) => x !== n) : [...days, n].sort())}
                  className={cn("h-8 w-10 rounded-md border text-xs font-medium", on ? "border-navy bg-navy text-white" : "border-line bg-white text-slate-600 hover:border-slate-400")}
                  aria-pressed={on}
                >
                  {d.slice(0, 3)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <Label htmlFor="start_time">From</Label>
            <Input id="start_time" name="start_time" type="time" step={300} value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="end_time">To</Label>
            <Input id="end_time" name="end_time" type="time" step={300} value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="slot_minutes">Each</Label>
            <Select id="slot_minutes" name="slot_minutes" value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
              {[15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>{m} min</option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="location">Where</Label>
          <Input id="location" name="location" placeholder="e.g. Room 204, or a Google Meet link" maxLength={200} />
        </div>
        <div className="flex items-center gap-3">
          <p className="flex-1 text-xs text-slate-500">
            {preview && days.length ? `${preview} slot${preview === 1 ? "" : "s"} a day on ${days.length} day${days.length === 1 ? "" : "s"}` : "Pick days and a time range"}
          </p>
          <Button type="submit" size="sm" disabled={pending || !days.length || !preview}>
            <Plus className="size-3.5" />
            Add hours
          </Button>
        </div>
        {error && <p className="text-xs text-rose-600">{error}</p>}
      </form>
    </Card>
  );
}

export function BookForStudent({ students, defaultStudent }: { students: { id: string; name: string }[]; defaultStudent: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <Card id="book">
      <CardHeader title="Book a student in" description="Any time, outside your hours too. The student is emailed." />
      <form
        ref={formRef}
        className="space-y-3 p-5"
        action={(form) =>
          start(async () => {
            const res = await counselorBookMeeting(form);
            setResult(res?.error ? { ok: false, text: res.error } : { ok: true, text: "Booked. The student has been told." });
            if (!res?.error) formRef.current?.reset();
          })
        }
      >
        <div>
          <Label htmlFor="student_id">Student</Label>
          <Select id="student_id" name="student_id" defaultValue={defaultStudent} required>
            <option value="">Choose…</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-1">
            <Label htmlFor="date">Date</Label>
            <Input id="date" name="date" type="date" min={schoolToday()} required />
          </div>
          <div>
            <Label htmlFor="time">Time</Label>
            <Input id="time" name="time" type="time" step={300} required />
          </div>
          <div>
            <Label htmlFor="minutes">Length</Label>
            <Select id="minutes" name="minutes" defaultValue={30}>
              {[15, 20, 30, 45, 60, 90].map((m) => (
                <option key={m} value={m}>{m} min</option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="book_location">Where</Label>
          <Input id="book_location" name="location" maxLength={200} />
        </div>
        <div>
          <Label htmlFor="book_topic">Topic</Label>
          <Textarea id="book_topic" name="topic" rows={2} maxLength={500} placeholder="e.g. Final check of your Common App" />
        </div>
        <div className="flex items-center gap-3">
          {result && <span className={cn("flex-1 text-xs", result.ok ? "text-emerald-700" : "text-rose-600")}>{result.text}</span>}
          <Button type="submit" size="sm" className="ml-auto" disabled={pending}>{pending ? "Booking…" : "Book meeting"}</Button>
        </div>
      </form>
    </Card>
  );
}
