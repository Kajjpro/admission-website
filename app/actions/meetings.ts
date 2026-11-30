"use server";

import { revalidatePath } from "next/cache";
import { authedClient } from "@/lib/auth";
import { queueEmails } from "@/lib/jobs";
import { schoolTime } from "@/lib/meetings";

function refresh() {
  revalidatePath("/meetings");
  revalidatePath("/counselor/meetings");
  revalidatePath("/dashboard");
  revalidatePath("/counselor");
}

const friendly = (e: { code?: string; message: string }) =>
  e.code === "23505" ? "Someone just booked that time. Please pick another." : e.message.includes("row-level security") ? "You can't book that." : e.message;

export async function bookMeeting(input: { counselorId: string; startsAt: string; endsAt: string; topic: string }) {
  const { supabase, userId } = await authedClient();
  const { error } = await supabase.from("meetings").insert({
    counselor_id: input.counselorId,
    student_id: userId,
    starts_at: input.startsAt,
    ends_at: input.endsAt, // the database sets the real end from the counsellor's slot length
    topic: input.topic.trim().slice(0, 500) || null,
  });
  if (error) return { error: friendly(error) };
  refresh();
  queueEmails();
}

/** A counsellor sets up a meeting with one of their students at any time. */
export async function counselorBookMeeting(form: FormData) {
  const { supabase, userId } = await authedClient();
  const studentId = String(form.get("student_id") ?? "");
  const date = String(form.get("date") ?? "");
  const time = String(form.get("time") ?? "");
  const minutes = Number(form.get("minutes") ?? 30);
  if (!studentId || !date || !time) return { error: "Choose a student, a date and a time." };
  const startsAt = schoolTime(date, time);
  const { error } = await supabase.from("meetings").insert({
    counselor_id: userId,
    student_id: studentId,
    starts_at: startsAt,
    ends_at: new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString(),
    topic: String(form.get("topic") ?? "").trim().slice(0, 500) || null,
    location: String(form.get("location") ?? "").trim().slice(0, 200) || null,
  });
  if (error) return { error: friendly(error) };
  refresh();
  queueEmails();
}

export async function cancelMeeting(id: string, reason: string) {
  const { supabase } = await authedClient();
  const { error } = await supabase
    .from("meetings")
    .update({ status: "cancelled", cancel_reason: reason.trim().slice(0, 300) || null })
    .eq("id", id)
    .eq("status", "booked");
  if (error) return { error: friendly(error) };
  refresh();
  queueEmails();
}

export async function addAvailability(form: FormData) {
  const { supabase } = await authedClient();
  const weekdays = form.getAll("weekday").map(Number).filter((d) => d >= 1 && d <= 7);
  const start = String(form.get("start_time") ?? "");
  const end = String(form.get("end_time") ?? "");
  if (!weekdays.length) return { error: "Pick at least one day." };
  if (!start || !end || end <= start) return { error: "The end time must be after the start time." };
  const rows = weekdays.map((weekday) => ({
    weekday,
    start_time: start,
    end_time: end,
    slot_minutes: Number(form.get("slot_minutes") ?? 30),
    location: String(form.get("location") ?? "").trim().slice(0, 200) || null,
  }));
  const { error } = await supabase.from("availability").insert(rows);
  if (error) return { error: error.message };
  refresh();
}

export async function deleteAvailability(id: string) {
  const { supabase } = await authedClient();
  const { error } = await supabase.from("availability").delete().eq("id", id);
  if (error) return { error: error.message };
  refresh();
}
