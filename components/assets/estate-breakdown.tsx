"use client";

import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, PieChart, Users } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ASSET_KIND_META } from "@/lib/assets/meta";
import { computeEstateBreakdown } from "@/lib/client/legacy-tools";
import { formatCompactCurrency } from "@/lib/format";
import type { AssetKind, AssetWithAssignments } from "@/lib/types/asset";
import { cn } from "@/lib/utils";

const KIND_ORDER: AssetKind[] = ["FINANCIAL_ASSET", "PHYSICAL_ASSET", "DIGITAL_ASSET"];

const BAR_CLASS: Record<AssetKind, string> = {
  FINANCIAL_ASSET: "bg-viz-1",
  PHYSICAL_ASSET: "bg-viz-2",
  DIGITAL_ASSET: "bg-viz-3",
};

const DOT_CLASS: Record<AssetKind, string> = {
  FINANCIAL_ASSET: "bg-viz-1",
  PHYSICAL_ASSET: "bg-viz-2",
  DIGITAL_ASSET: "bg-viz-3",
};

/**
 * Colorful Estate Breakdown & Allocation Health strip on `/assets`.
 * Clicking any asset class or health pill applies that filter directly in the
 * Asset Vault table below.
 */
export function EstateBreakdown({
  items,
  onSelectKind,
  onSelectUnassigned,
}: {
  items: AssetWithAssignments[];
  onSelectKind: (kind: AssetKind) => void;
  onSelectUnassigned: () => void;
}) {
  const breakdown = useMemo(() => computeEstateBreakdown(items), [items]);
  const primary = breakdown.currencies[0] ?? null;

  if (breakdown.totalCount === 0) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      {/* Asset Value Composition */}
      <Card className="border-glass-border glass">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-medium">
                <PieChart className="size-4 text-primary" aria-hidden />
                Estate breakdown by class
              </CardTitle>
              <CardDescription className="text-xs">
                {primary
                  ? `${formatCompactCurrency(primary.totalValue, primary.currency)} recorded in ${primary.currency}${breakdown.currencies.length > 1 ? ` · +${breakdown.currencies.length - 1} other currency (not converted)` : ""}`
                  : "Counts shown by class — add estimated values to see proportional value split."}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3.5">
          {/* Proportional stacked bar */}
          <div
            role="img"
            aria-label={
              primary
                ? KIND_ORDER.map(
                    (k) => `${ASSET_KIND_META[k].label} ${primary.byKind[k].share}%`,
                  ).join(", ")
                : KIND_ORDER.map(
                    (k) => `${ASSET_KIND_META[k].label} ${breakdown.byKindCount[k]}`,
                  ).join(", ")
            }
            className="flex h-3 w-full overflow-hidden rounded-full bg-muted/60"
          >
            {KIND_ORDER.map((kind) => {
              const pct = primary
                ? primary.byKind[kind].share
                : breakdown.totalCount > 0
                  ? (breakdown.byKindCount[kind] / breakdown.totalCount) * 100
                  : 0;
              if (pct <= 0) return null;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onSelectKind(kind)}
                  style={{ width: `${pct}%` }}
                  title={`Filter ${ASSET_KIND_META[kind].label} assets`}
                  className={cn(
                    "h-full transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    BAR_CLASS[kind],
                  )}
                />
              );
            })}
          </div>

          {/* Clickable legend */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {KIND_ORDER.map((kind) => {
              const count = breakdown.byKindCount[kind];
              const split = primary?.byKind[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onSelectKind(kind)}
                  className="flex items-center justify-between gap-2 rounded-lg border border-glass-border bg-surface/50 px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-surface/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn("size-2.5 shrink-0 rounded-full", DOT_CLASS[kind])} />
                    <span className="truncate text-xs font-medium">
                      {ASSET_KIND_META[kind].label}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs tabular-nums">
                    {split && split.value > 0 ? (
                      <>
                        <span className="font-medium text-foreground">{split.share}%</span>
                        <span className="block text-[10px] text-muted-foreground">
                          {formatCompactCurrency(split.value, primary.currency)}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">
                        {count} item{count === 1 ? "" : "s"}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Allocation Health */}
      <Card className="border-glass-border glass">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            {breakdown.unassignedCount > 0 || breakdown.mismatchCount > 0 ? (
              <AlertTriangle className="size-4 text-warning" aria-hidden />
            ) : (
              <CheckCircle2 className="size-4 text-success" aria-hidden />
            )}
            Beneficiary allocation health
          </CardTitle>
          <CardDescription className="text-xs">
            {breakdown.assignedPct}% of held assets have at least one beneficiary assigned.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Assigned coverage</span>
              <span className="font-medium tabular-nums">
                {breakdown.assignedCount}/{breakdown.totalCount} assets ({breakdown.assignedPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/60">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300",
                  breakdown.assignedPct === 100 ? "bg-success" : "bg-primary",
                )}
                style={{ width: `${breakdown.assignedPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {breakdown.unassignedCount > 0 ? (
              <button
                type="button"
                onClick={onSelectUnassigned}
                className="inline-flex items-center gap-1.5 rounded-full border border-warning/35 bg-warning/10 px-3 py-1 text-xs font-medium text-warning transition-colors hover:bg-warning/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Users className="size-3.5" aria-hidden />
                {breakdown.unassignedCount} unassigned — filter
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs font-medium text-success">
                <CheckCircle2 className="size-3.5" aria-hidden />
                All held assets assigned
              </span>
            )}

            {breakdown.mismatchCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/35 bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive">
                <AlertTriangle className="size-3.5" aria-hidden />
                {breakdown.mismatchCount} allocation sum ≠ 100%
              </span>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
