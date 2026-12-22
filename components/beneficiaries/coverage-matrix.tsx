"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Coins, FileText, Gem, Globe, Minus, Video } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { CardSkeleton } from "@/components/shared/loading-skeleton";
import { StatusBadge } from "@/components/shared/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAssets } from "@/hooks/use-assets";
import { useDocuments } from "@/hooks/use-documents";
import { useVideos } from "@/hooks/use-videos";
import { buildCoverageMatrix, type CoverageRowKind } from "@/lib/client/legacy-tools";
import { initials } from "@/lib/format";
import type { BeneficiaryWithRoles } from "@/lib/types/beneficiary";
import { cn } from "@/lib/utils";

type MatrixFilter = "all" | "unassigned" | "mismatch";

const KIND_META: Record<CoverageRowKind, { label: string; icon: typeof Coins; color: string }> = {
  FINANCIAL_ASSET: { label: "Financial", icon: Coins, color: "text-viz-1" },
  PHYSICAL_ASSET: { label: "Physical", icon: Gem, color: "text-viz-2" },
  DIGITAL_ASSET: { label: "Digital", icon: Globe, color: "text-viz-3" },
  VIDEO: { label: "Video", icon: Video, color: "text-primary" },
};

/**
 * Toggleable "Who gets What" coverage matrix inside `/beneficiaries`.
 *
 * Uses exact live assignment arrays for Assets (with allocation %) and Videos.
 * Documents list endpoints expose only `shareCount` (to avoid N+1 requests), so
 * unshared documents are summarized honestly right below the matrix.
 */
export function CoverageMatrix({ beneficiaries }: { beneficiaries: BeneficiaryWithRoles[] }) {
  const [filter, setFilter] = useState<MatrixFilter>("all");
  const financial = useAssets("FINANCIAL_ASSET", {});
  const physical = useAssets("PHYSICAL_ASSET", {});
  const digital = useAssets("DIGITAL_ASSET", {});
  const videos = useVideos({});
  const documents = useDocuments({ limit: 100 });

  const isError =
    financial.isError || physical.isError || digital.isError || videos.isError || documents.isError;
  const isPending =
    financial.isPending ||
    physical.isPending ||
    digital.isPending ||
    videos.isPending ||
    documents.isPending;

  const matrix = useMemo(() => {
    const assets = [
      ...(financial.data?.items ?? []),
      ...(physical.data?.items ?? []),
      ...(digital.data?.items ?? []),
    ];
    return buildCoverageMatrix(
      assets,
      videos.data?.items ?? [],
      documents.data?.items ?? [],
      beneficiaries,
    );
  }, [financial.data, physical.data, digital.data, videos.data, documents.data, beneficiaries]);

  if (isError) {
    return (
      <ErrorState
        title="Could not build the coverage matrix"
        description="One of your vault lists could not be loaded. Try again in a moment."
        onRetry={() => {
          void financial.refetch();
          void physical.refetch();
          void digital.refetch();
          void videos.refetch();
          void documents.refetch();
        }}
      />
    );
  }

  if (isPending) return <CardSkeleton rows={5} />;

  if (beneficiaries.length === 0) {
    return (
      <EmptyState
        compact
        icon={Globe}
        title="Add a beneficiary to see coverage"
        description="Once you add people, this matrix maps every asset and video message across them so gaps stand out immediately."
      />
    );
  }

  const visibleRows = matrix.rows.filter((row) => {
    if (filter === "unassigned") return row.assignedCount === 0;
    if (filter === "mismatch") return row.allocationMismatch;
    return true;
  });

  const totalItems = matrix.rows.length;
  const coveragePct = totalItems > 0 ? Math.round((matrix.assignedCount / totalItems) * 100) : 0;

  return (
    <div className="space-y-4">
      <Card className="border-glass-border glass">
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <CardTitle className="text-base">Who gets what — Coverage Matrix</CardTitle>
            <CardDescription>
              {totalItems === 0
                ? "Add assets or video messages to map assignments across your beneficiaries."
                : `${matrix.assignedCount} of ${totalItems} assets & videos assigned (${coveragePct}%) · ${matrix.unassignedCount} unassigned${matrix.mismatchCount ? ` · ${matrix.mismatchCount} allocation warning${matrix.mismatchCount === 1 ? "" : "s"}` : ""}`}
            </CardDescription>
          </div>
          <Tabs value={filter} onValueChange={(v) => setFilter(v as MatrixFilter)}>
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="all">All · {totalItems}</TabsTrigger>
              <TabsTrigger value="unassigned">Unassigned · {matrix.unassignedCount}</TabsTrigger>
              <TabsTrigger value="mismatch">Mismatch · {matrix.mismatchCount}</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          {visibleRows.length === 0 ? (
            <p className="rounded-xl border border-glass-border bg-surface/40 p-6 text-center text-sm text-muted-foreground">
              {totalItems === 0
                ? "No assets or videos recorded yet."
                : "No items match this filter — great coverage!"}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-glass-border">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-glass-border bg-surface/70">
                    <th className="sticky left-0 z-10 min-w-52 bg-surface/95 px-4 py-3 text-left text-xs font-medium text-muted-foreground backdrop-blur">
                      Asset / Video
                    </th>
                    {beneficiaries.map((b) => (
                      <th key={b.id} className="px-3 py-3 text-center text-xs font-medium">
                        <div className="flex flex-col items-center gap-1">
                          <Avatar className="size-7">
                            <AvatarFallback className="bg-primary/15 text-[11px] font-medium text-primary">
                              {initials(b.name)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="max-w-24 truncate text-foreground">{b.name}</span>
                        </div>
                      </th>
                    ))}
                    <th className="px-3 py-3 text-right text-xs font-medium text-muted-foreground">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-glass-border/70">
                  {visibleRows.map((row) => {
                    const meta = KIND_META[row.kind];
                    const Icon = meta.icon;
                    return (
                      <tr
                        key={row.key}
                        className={cn(
                          "transition-colors hover:bg-surface/60",
                          row.assignedCount === 0 && "bg-warning/5",
                        )}
                      >
                        <td className="sticky left-0 z-10 bg-card/95 px-4 py-3 backdrop-blur">
                          <Link
                            href={row.href}
                            className="flex items-center gap-2.5 rounded outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Icon className={cn("size-4 shrink-0", meta.color)} aria-hidden />
                            <span className="min-w-0">
                              <span className="block max-w-52 truncate font-medium">
                                {row.name}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
                                {meta.label}
                              </span>
                            </span>
                          </Link>
                        </td>
                        {beneficiaries.map((b) => {
                          const value = row.cells[b.id];
                          return (
                            <td key={b.id} className="px-3 py-3 text-center">
                              {value ? (
                                <span className="inline-flex items-center justify-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-medium text-success tabular-nums">
                                  <Check className="size-3" aria-hidden />
                                  {value === "Assigned" ? "Yes" : value}
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center justify-center text-muted-foreground/40"
                                  aria-label="Not assigned"
                                >
                                  <Minus className="size-3.5" aria-hidden />
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-3 py-3 text-right">
                          {row.assignedCount === 0 ? (
                            <StatusBadge tone="warning">Unassigned</StatusBadge>
                          ) : row.allocationMismatch ? (
                            <StatusBadge tone="danger" icon={AlertTriangle}>
                              Sum ≠ 100%
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="success">Covered</StatusBadge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Honest Document Sharing Summary */}
      <Card className="border-glass-border glass">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="icon-tile size-9 shrink-0 text-primary">
              <FileText className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium">
                Document vault sharing: {matrix.sharedDocumentCount} shared ·{" "}
                {matrix.unsharedDocuments.length} private
              </p>
              <p className="text-xs text-muted-foreground">
                {matrix.unsharedDocuments.length > 0
                  ? `Private documents (e.g. ${matrix.unsharedDocuments
                      .slice(0, 3)
                      .map((d) => d.name)
                      .join(", ")}) stay owner-only until you share them.`
                  : "Every uploaded document is shared with at least one beneficiary."}
              </p>
            </div>
          </div>
          <Link
            href="/documents"
            className="shrink-0 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Manage document sharing
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
