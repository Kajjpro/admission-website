import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommentTopic, ThreadComment } from "./types";

export async function getThread(supabase: SupabaseClient, topic: CommentTopic, topicId: string): Promise<ThreadComment[]> {
  const { data } = await supabase
    .from("comments")
    .select("id, topic, topic_id, author_id, body, created_at, author:profiles!comments_author_id_fkey(full_name, role)")
    .eq("topic", topic)
    .eq("topic_id", topicId)
    .order("created_at");
  return (data ?? []) as unknown as ThreadComment[];
}
