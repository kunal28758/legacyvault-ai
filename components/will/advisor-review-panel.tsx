"use client";

import { useState } from "react";
import { CheckCircle2, Copy, MessageSquarePlus, Scale, ShieldOff, UserCheck } from "lucide-react";
import { toast } from "sonner";

import { FormField } from "@/components/shared/form-field";
import { SectionHeading } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useAdvisorReviews,
  useCreateAdvisorReview,
  useResolveAdvisorComment,
  useRevokeAdvisorReview,
} from "@/hooks/use-advisor";
import { isReverificationCancelled, useReverifiedAction } from "@/hooks/use-reverified-action";
import { useNow } from "@/hooks/use-now";
import { ApiError } from "@/lib/client/api-client";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { AdvisorRole } from "@/lib/types/advisor";

interface AdvisorReviewPanelProps {
  planId: string;
}

const ROLE_LABELS: Record<AdvisorRole, string> = {
  LEGAL_ADVISOR: "Legal advisor",
  EXECUTOR: "Executor",
};

export function AdvisorReviewPanel({ planId }: AdvisorReviewPanelProps) {
  const reviewsQuery = useAdvisorReviews();
  const createReview = useCreateAdvisorReview();
  const revokeReview = useRevokeAdvisorReview();
  const resolveComment = useResolveAdvisorComment();
  const reverified = useReverifiedAction();
  const now = useNow();

  const [advisorName, setAdvisorName] = useState("");
  const [advisorEmail, setAdvisorEmail] = useState("");
  const [advisorRole, setAdvisorRole] = useState<AdvisorRole>("LEGAL_ADVISOR");
  const [expiresInDays, setExpiresInDays] = useState("14");
  const [lastShareUrl, setLastShareUrl] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    try {
      const result = await reverified(() =>
        createReview.mutateAsync({
          advisorName,
          advisorEmail,
          advisorRole,
          legacyPlanId: planId,
          expiresInDays: Number(expiresInDays) || 14,
        }),
      );
      setLastShareUrl(result.shareUrl);
      setAdvisorName("");
      setAdvisorEmail("");
      toast.success("Read-only advisor review link created");
    } catch (error) {
      if (isReverificationCancelled(error)) return;
      toast.error(
        error instanceof ApiError ? error.message : "Could not create advisor review link.",
      );
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Advisor review link copied");
    } catch {
      toast.error("Copy failed — copy the link manually.");
    }
  }

  const reviews = reviewsQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <SectionHeading
        title="Advisor & executor review"
        description="Read-only, revocable review link. Vault files and secrets stay hidden."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="glass lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="size-4 text-primary" aria-hidden />
              Invite advisor or executor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-3">
              <FormField label="Full name" required>
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    value={advisorName}
                    onChange={(e) => setAdvisorName(e.target.value)}
                    placeholder="e.g. Adv. Priya Sharma"
                  />
                )}
              </FormField>
              <FormField label="Email" required>
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    type="email"
                    value={advisorEmail}
                    onChange={(e) => setAdvisorEmail(e.target.value)}
                    placeholder="advisor@lawfirm.example"
                  />
                )}
              </FormField>
              <div className="grid grid-cols-2 gap-2">
                <FormField label="Role">
                  {(fieldProps) => (
                    <Select
                      value={advisorRole}
                      onValueChange={(v) => setAdvisorRole(v as AdvisorRole)}
                      items={[
                        { value: "LEGAL_ADVISOR", label: "Legal advisor" },
                        { value: "EXECUTOR", label: "Executor" },
                      ]}
                    >
                      <SelectTrigger id={fieldProps.id}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="LEGAL_ADVISOR">Legal advisor</SelectItem>
                        <SelectItem value="EXECUTOR">Executor</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
                <FormField label="Expires">
                  {(fieldProps) => (
                    <Select
                      value={expiresInDays}
                      onValueChange={(v) => setExpiresInDays(v ?? "14")}
                      items={[
                        { value: "7", label: "7 days" },
                        { value: "14", label: "14 days" },
                        { value: "30", label: "30 days" },
                      ]}
                    >
                      <SelectTrigger id={fieldProps.id}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="7">7 days</SelectItem>
                        <SelectItem value="14">14 days</SelectItem>
                        <SelectItem value="30">30 days</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
              </div>
              <Button type="submit" className="w-full" disabled={createReview.isPending}>
                <MessageSquarePlus data-icon="inline-start" />
                {createReview.isPending ? "Creating link…" : "Create review link"}
              </Button>
            </form>

            {lastShareUrl && (
              <div className="mt-4 space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                <p className="font-medium text-foreground">
                  Copy this link now — it is shown only once:
                </p>
                <p className="[overflow-wrap:anywhere] break-words text-muted-foreground">
                  {lastShareUrl}
                </p>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void copyUrl(lastShareUrl)}
                >
                  <Copy data-icon="inline-start" />
                  Copy link
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="glass lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Active links &amp; feedback ({reviews.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {reviewsQuery.isPending ? (
              <p className="text-sm text-muted-foreground">Loading advisor reviews…</p>
            ) : reviewsQuery.isError ? (
              <p className="text-sm text-destructive">
                Could not load advisor reviews right now. Try refreshing in a moment.
              </p>
            ) : reviews.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No advisor or executor review links created yet.
              </p>
            ) : (
              reviews.map((review) => {
                const expired = Date.parse(review.expiresAt) <= now;
                const active = !review.revokedAt && !expired;
                return (
                  <article
                    key={review.id}
                    className="space-y-3 rounded-xl border border-border p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <UserCheck className="size-4 text-primary" aria-hidden />
                          {review.advisorName}
                          <StatusBadge tone="info">{ROLE_LABELS[review.advisorRole]}</StatusBadge>
                          <StatusBadge tone={active ? "success" : "neutral"}>
                            {review.revokedAt ? "Revoked" : expired ? "Expired" : "Active"}
                          </StatusBadge>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {review.advisorEmail} · Expires {formatDateTime(review.expiresAt)}
                          {review.lastViewedAt
                            ? ` · Last viewed ${formatRelative(review.lastViewedAt, Math.max(now, Date.parse(review.lastViewedAt)))}`
                            : " · Not opened yet"}
                        </p>
                      </div>
                      {active && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={revokeReview.isPending}
                          onClick={async () => {
                            try {
                              await revokeReview.mutateAsync(review.id);
                              toast.success("Advisor review link revoked");
                            } catch (error) {
                              toast.error(
                                error instanceof ApiError
                                  ? error.message
                                  : "Could not revoke link.",
                              );
                            }
                          }}
                        >
                          <ShieldOff data-icon="inline-start" />
                          Revoke
                        </Button>
                      )}
                    </div>

                    {review.comments.length > 0 && (
                      <ul className="space-y-2 border-t border-border pt-2">
                        {review.comments.map((comment) => (
                          <li
                            key={comment.id}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-muted/30 p-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="font-medium">
                                [{comment.sectionKey}] {comment.authorName} ·{" "}
                                <span className="font-normal text-muted-foreground">
                                  {formatRelative(
                                    comment.createdAt,
                                    Math.max(now, Date.parse(comment.createdAt)),
                                  )}
                                </span>
                              </p>
                              <p className={comment.resolved ? "line-through opacity-65" : ""}>
                                {comment.body}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              disabled={resolveComment.isPending}
                              onClick={async () => {
                                try {
                                  await resolveComment.mutateAsync({
                                    commentId: comment.id,
                                    resolved: !comment.resolved,
                                  });
                                } catch (error) {
                                  toast.error(
                                    error instanceof ApiError
                                      ? error.message
                                      : "Could not update that comment.",
                                  );
                                }
                              }}
                            >
                              <CheckCircle2 data-icon="inline-start" />
                              {comment.resolved ? "Reopen" : "Resolve"}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
