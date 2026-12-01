import { createClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/utils";
import { Card, CardHeader } from "@/components/ui";
import { ConfirmSignupButton } from "./confirm-signup-button";

/** Accounts whose confirmation email hasn't been clicked. Admin-only (the database checks). */
export async function WaitingSignups({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_unconfirmed_users");
  const rows = (data ?? []) as { id: string; email: string; full_name: string | null; created_at: string; confirmation_sent_at: string | null }[];
  if (!rows.length && hideWhenEmpty) return null;

  return (
    <Card className={rows.length ? "border-amber-200" : undefined}>
      <CardHeader
        title={`Waiting to confirm their email (${rows.length})`}
        description="These people signed up but haven't clicked the link in their confirmation email, so they can't sign in yet. If you know who they are, confirm them here."
      />
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{u.full_name || u.email}</p>
                <p className="truncate text-xs text-slate-500">
                  {u.email} · signed up {timeAgo(u.created_at)}
                  {u.confirmation_sent_at ? ` · email sent ${timeAgo(u.confirmation_sent_at)}` : ""}
                </p>
              </div>
              <ConfirmSignupButton id={u.id} name={u.full_name || u.email} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-5 text-sm text-slate-500">Nobody is waiting.</p>
      )}
    </Card>
  );
}
