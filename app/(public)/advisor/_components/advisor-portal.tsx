"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileText, MessageSquarePlus, Scale, ScrollText, Users } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, apiClient } from "@/lib/client/api-client";
import { formatDateTime } from "@/lib/format";
import type { AdvisorPortalView, AdvisorSectionKey } from "@/lib/types/advisor";

function takeSecret(): string | null {
  const secret = new URLSearchParams(window.location.hash.slice(1)).get("t");
  if (window.location.hash) {
    window.history.replaceState(null, "", window.location.pathname);
  }
  return secret;
}

export function AdvisorPortal() {
  const [state, setState] = useState<"opening" | "ready" | "refused">("opening");
  const [message, setMessage] = useState<string | null>(null);
  const [data, setData] = useState<AdvisorPortalView | null>(null);
  const [sectionKey, setSectionKey] = useState<AdvisorSectionKey>("general");
  const [commentBody, setCommentBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const exchanged = useRef(false);

  const load = useCallback(async () => {
    const res = await apiClient.get<AdvisorPortalView>("/advisor/portal");
    setData(res.data);
    setState("ready");
  }, []);

  useEffect(() => {
    if (exchanged.current) return;
    exchanged.current = true;
    void (async () => {
      const token = takeSecret();
      try {
        if (token) {
          await apiClient.post("/advisor/portal/exchange", { token });
        }
        await load();
      } catch (error) {
        setState("refused");
        setMessage(
          error instanceof ApiError
            ? error.message
            : "This advisor review link is expired or revoked.",
        );
      }
    })();
  }, [load]);

  async function submitComment(event: React.FormEvent) {
    event.preventDefault();
    if (!commentBody.trim()) return;
    setSubmitting(true);
    setMessage(null);
    try {
      await apiClient.post("/advisor/portal/comments", {
        sectionKey,
        body: commentBody.trim(),
      });
      setCommentBody("");
      await load();
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Could not post your comment.");
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    await apiClient.post("/advisor/portal/logout", {});
    setData(null);
    setState("refused");
    setMessage("Signed out of this advisor review link.");
  }

  if (state === "opening") {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (state === "refused" || !data) {
    return (
      <Card>
        <CardHeader>
          <h1 className="font-heading text-xl font-medium">Advisor review link unavailable</h1>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>{message ?? "This review link may have expired or been revoked by the owner."}</p>
          <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            Back to home page
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Scale className="size-4 text-primary" aria-hidden />
          Read-only {data.review.advisorRole === "EXECUTOR" ? "Executor" : "Legal Advisor"} Review
        </p>
        <h1 className="text-2xl font-semibold sm:text-3xl">
          Legacy Plan for {data.review.ownerName}
        </h1>
        <p className="text-xs text-muted-foreground">
          Invited reviewer: {data.review.advisorName} · Link expires{" "}
          {formatDateTime(data.review.expiresAt)}. Encrypted asset numbers and document contents are
          not exposed here.
        </p>
      </header>

      {data.plan ? (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ScrollText className="size-4 text-primary" aria-hidden />
              Plan v{data.plan.version} ({data.plan.status})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.plan.sections.map((section) => {
              const entries = Object.entries(section.data);
              return (
                <div key={section.key} className="rounded-xl border border-border p-3 text-sm">
                  <p className="font-medium">{section.title}</p>
                  {entries.length > 0 ? (
                    <dl className="mt-2 space-y-1.5 text-xs">
                      {entries.map(([key, value]) => (
                        <div key={key} className="grid gap-0.5 sm:grid-cols-[12rem_1fr] sm:gap-3">
                          <dt className="text-muted-foreground">{humanizeFieldKey(key)}</dt>
                          <dd className="break-words text-foreground">{formatFieldValue(value)}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="mt-1.5 text-xs text-muted-foreground">No details recorded yet.</p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : (
        <Card className="glass">
          <CardContent className="p-5 text-sm text-muted-foreground">
            The owner has not started a legacy plan draft yet.
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="glass">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Users className="size-4 text-primary" aria-hidden />
              Beneficiaries ({data.beneficiaries.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.beneficiaries.length === 0 ? (
              <p className="text-xs text-muted-foreground">None listed.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {data.beneficiaries.map((b, i) => (
                  <li key={i}>
                    <span className="font-medium">{b.name}</span>{" "}
                    <span className="text-muted-foreground">({b.relationship})</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="glass">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <FileText className="size-4 text-primary" aria-hidden />
              Vault document titles ({data.documentNames.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.documentNames.length === 0 ? (
              <p className="text-xs text-muted-foreground">None uploaded.</p>
            ) : (
              <ul className="space-y-1 text-xs">
                {data.documentNames.map((name, i) => (
                  <li key={i} className="truncate">
                    {name}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="glass">
        <CardHeader>
          <CardTitle className="text-base">Review feedback &amp; notes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={submitComment} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
              <div className="space-y-1.5">
                <Label htmlFor="advisor-section">Section</Label>
                <Select
                  value={sectionKey}
                  onValueChange={(v) => setSectionKey(v as AdvisorSectionKey)}
                  items={[
                    { value: "general", label: "General" },
                    { value: "personal-details", label: "Personal details" },
                    { value: "family-information", label: "Family information" },
                    { value: "beneficiaries", label: "Beneficiaries" },
                    { value: "special-wishes", label: "Special wishes" },
                    { value: "document-attachments", label: "Document attachments" },
                  ]}
                >
                  <SelectTrigger id="advisor-section">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">General</SelectItem>
                    <SelectItem value="personal-details">Personal details</SelectItem>
                    <SelectItem value="family-information">Family information</SelectItem>
                    <SelectItem value="beneficiaries">Beneficiaries</SelectItem>
                    <SelectItem value="special-wishes">Special wishes</SelectItem>
                    <SelectItem value="document-attachments">Document attachments</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="advisor-comment">Feedback comment</Label>
                <Textarea
                  id="advisor-comment"
                  rows={3}
                  maxLength={2000}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Suggest missing clauses, witness formalities, or inconsistencies for the owner to review…"
                />
              </div>
            </div>
            {message && (
              <p role="alert" className="text-xs text-destructive">
                {message}
              </p>
            )}
            <Button type="submit" disabled={submitting || commentBody.trim().length < 2}>
              <MessageSquarePlus data-icon="inline-start" />
              {submitting ? "Posting…" : "Post feedback"}
            </Button>
          </form>

          {data.comments.length > 0 && (
            <ul className="space-y-2 border-t border-border pt-3">
              {data.comments.map((comment) => (
                <li key={comment.id} className="rounded-lg border border-border p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      [{comment.sectionKey}] {comment.authorName}
                    </span>
                    {comment.resolved && (
                      <span className="inline-flex items-center gap-1 text-success">
                        <CheckCircle2 className="size-3.5" aria-hidden /> Resolved
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm">{comment.body}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          Sign out of this link
        </Button>
      </div>
    </div>
  );
}

function humanizeFieldKey(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}

function formatFieldValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map(formatFieldValue).join(", ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${humanizeFieldKey(k)}: ${formatFieldValue(v)}`)
      .join(" · ");
  }
  return String(value);
}
