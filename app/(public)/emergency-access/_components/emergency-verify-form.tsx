"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, ShieldAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiClient } from "@/lib/client/api-client";

/**
 * Code entry, and then the wait (FR-J003–J005).
 *
 * Verifying proves the request came from the right mailbox; it grants nothing.
 * After that the page polls the request's own status — which says only what
 * state it is in — until the owner decides or their timeout rule does.
 */
type Status = "VERIFYING" | "VERIFIED" | "FAILED" | "EXPIRED" | string;

const POLL_MS = 15_000;

export function EmergencyVerifyForm() {
  const requestId = useSearchParams().get("r");
  const queryClient = useQueryClient();
  const statusKey = ["emergency-request-status", requestId ?? "none"] as const;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The request's own state, polled only while a decision is outstanding.
  const statusQuery = useQuery({
    queryKey: statusKey,
    enabled: Boolean(requestId),
    queryFn: async ({ signal }) => {
      const { data } = await apiClient.get<{ status: Status }>(
        `/emergency-access/requests/${requestId}/status`,
        { signal },
      );
      return data.status;
    },
    refetchInterval: (query) => (query.state.data === "VERIFIED" ? POLL_MS : false),
    retry: false,
  });

  const status = statusQuery.data ?? null;

  const verify = async () => {
    if (!requestId) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await apiClient.post<{ status: Status }>("/emergency-access/verify", {
        requestId,
        code: code.trim(),
      });
      if (data.status === "VERIFYING") {
        setError("That code was not right. Try again.");
      } else {
        // Update the query cache directly so polling starts immediately while VERIFIED
        // and clears automatically once the owner approves, denies, or it expires.
        queryClient.setQueryData(statusKey, data.status);
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "We could not check that code just now.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!requestId) {
    return (
      <Card className="glass">
        <CardHeader>
          <h1 className="font-heading text-xl leading-snug font-semibold">
            This link is incomplete
          </h1>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Open the link from the email you received, or start again from the link the account holder
          sent you.
        </CardContent>
      </Card>
    );
  }

  if (status && status !== "VERIFYING") return <Outcome status={status} />;

  return (
    <Card className="glass">
      <CardHeader>
        <h1 className="font-heading text-xl leading-snug font-semibold">Enter your code</h1>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (code.length === 6 && !busy) void verify();
          }}
        >
          <p className="text-sm text-muted-foreground">
            We emailed you a six-digit code. It expires in 15 minutes, and three wrong attempts end
            the request.
          </p>
          <div className="space-y-2">
            <Label htmlFor="emergency-code">Verification code</Label>
            <Input
              id="emergency-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="text-center text-2xl tracking-[0.4em]"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "emergency-code-error" : undefined}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </div>
          {error && (
            <p id="emergency-code-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="w-full"
            loading={busy}
            disabled={code.length !== 6 || busy}
          >
            {busy ? "Checking…" : "Verify"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Outcome({ status }: { status: Status }) {
  const view = OUTCOMES[status] ?? OUTCOMES.EXPIRED;
  const Icon = view.icon;
  return (
    <Card className="glass">
      <CardHeader className="flex flex-row items-center gap-3 space-y-0">
        <span
          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${view.tone}`}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <h1 className="font-heading text-xl leading-snug font-semibold">{view.title}</h1>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">{view.body}</CardContent>
    </Card>
  );
}

const OUTCOMES: Record<string, { icon: typeof Clock; tone: string; title: string; body: string }> =
  {
    VERIFIED: {
      icon: Clock,
      tone: "bg-brand-purple/15 text-brand-purple",
      title: "Verified — waiting for a decision",
      body: "Approval requested. If approved, your access link arrives by email.",
    },
    APPROVED: {
      icon: CheckCircle2,
      tone: "bg-success/15 text-success",
      title: "Approved",
      body: "Your access link is on its way by email. It is read-only and expires.",
    },
    AUTO_GRANTED: {
      icon: CheckCircle2,
      tone: "bg-success/15 text-success",
      title: "Approved",
      body: "The account holder's timeout rule granted this request. Your access link is on its way by email.",
    },
    ACTIVE: {
      icon: CheckCircle2,
      tone: "bg-success/15 text-success",
      title: "Access granted",
      body: "Your access link was sent by email. If you cannot find it, ask the account holder to send it again.",
    },
    DENIED: {
      icon: ShieldAlert,
      tone: "bg-destructive/10 text-destructive",
      title: "Not approved",
      body: "The account holder did not approve this request. You can ask again later if the situation changes.",
    },
    FAILED: {
      icon: ShieldAlert,
      tone: "bg-destructive/10 text-destructive",
      title: "This request has ended",
      body: "The code was entered incorrectly too many times, or it expired. Start again from the link the account holder sent you.",
    },
    REVOKED: {
      icon: ShieldAlert,
      tone: "bg-destructive/10 text-destructive",
      title: "Access was revoked",
      body: "The account holder ended this access. Ask them directly if you still need it.",
    },
    EXPIRED: {
      icon: Clock,
      tone: "bg-muted text-muted-foreground",
      title: "This request has expired",
      body: "Requests are open for a limited time. Start again from the link the account holder sent you.",
    },
  };
