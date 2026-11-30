"use server";

import { revalidatePath } from "next/cache";
import { authedClient } from "@/lib/auth";
import { queueEmails } from "@/lib/jobs";
import type { CommentTopic } from "@/lib/types";

function refresh(topic: CommentTopic, topicId: string) {
  if (topic === "letter") {
    revalidatePath(`/counselor/letters/${topicId}`);
    revalidatePath("/recommenders");
  } else {
    revalidatePath(`/counselor/profiles/${topicId}`);
    revalidatePath("/profile");
  }
}

export async function addComment(topic: CommentTopic, topicId: string, body: string) {
  const text = body.trim();
  if (!text) return { error: "Write something first." };
  if (text.length > 4000) return { error: "That's too long. Keep it under 4,000 characters." };
  const { supabase } = await authedClient();
  const { error } = await supabase.from("comments").insert({ topic, topic_id: topicId, body: text });
  if (error) return { error: error.message.includes("row-level security") ? "You can't reply here." : error.message };
  refresh(topic, topicId);
  queueEmails();
}

export async function deleteComment(id: string, topic: CommentTopic, topicId: string) {
  const { supabase } = await authedClient();
  const { error } = await supabase.from("comments").delete().eq("id", id);
  if (error) return { error: error.message };
  refresh(topic, topicId);
}
