"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { authedClient } from "@/lib/auth";

export async function setEmailPreference(key: "email_updates" | "email_digest", value: boolean) {
  const { supabase, userId } = await authedClient();
  const { error } = await supabase.from("profiles").update({ [key]: value }).eq("id", userId);
  if (error) return { error: error.message };
  revalidatePath("/settings");
}

export async function deleteMyAccount(confirmation: string) {
  if (confirmation.trim().toUpperCase() !== "DELETE") return { error: 'Type DELETE to confirm.' };
  const { supabase } = await authedClient();
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return { error: error.message };
  await supabase.auth.signOut();
  redirect("/login?deleted=1");
}
