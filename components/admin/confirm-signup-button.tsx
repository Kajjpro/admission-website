"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { confirmSignup } from "@/app/actions/health";
import { Button } from "@/components/ui";

export function ConfirmSignupButton({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-rose-600">{error}</span>}
      <Button
        size="sm"
        disabled={pending}
        onClick={() =>
          confirm(`Confirm ${name}? Only do this if you know this person really owns this email address.`) &&
          start(async () => {
            const res = await confirmSignup(id);
            setError(res?.error ?? null);
          })
        }
      >
        <Check className="size-3.5" />
        {pending ? "Confirming…" : "Confirm, let them sign in"}
      </Button>
    </div>
  );
}
