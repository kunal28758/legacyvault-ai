"use client";

import { useDeferredValue, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, MoreHorizontal, Pencil, Plus, Search, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";

import { AssetCard } from "@/components/assets/asset-card";

const AssignAssetDialog = dynamic(
  () => import("@/components/assets/assign-asset-dialog").then((m) => m.AssignAssetDialog),
  { ssr: false },
);
const AssetFormSheet = dynamic(
  () => import("@/components/assets/asset-form").then((m) => m.AssetFormSheet),
  { ssr: false },
);
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { GridSkeleton } from "@/components/shared/loading-skeleton";
import { PageHeader } from "@/components/shared/page-header";
import { StaggerGrid, StaggerItem } from "@/components/shared/page-transition";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAssets, useDeleteAsset } from "@/hooks/use-assets";
import { ApiError } from "@/lib/client/api-client";
import {
  ASSET_KIND_META,
  DIGITAL_CATEGORIES,
  FINANCIAL_CATEGORIES,
  PHYSICAL_CATEGORIES,
  hasSensitiveFields,
} from "@/lib/assets/meta";
import { assetHref } from "@/lib/client/legacy-graph";
import type { Asset, AssetKind, AssetWithAssignments } from "@/lib/types/asset";
import { formatCompactCurrency } from "@/lib/format";

const COPY: Record<AssetKind, { title: string; description: string; icon: typeof Wallet }> = {
  FINANCIAL_ASSET: {
    title: "Financial assets",
    description: "Banks, deposits, insurance & retirement. Account numbers stay encrypted.",
    icon: Wallet,
  },
  PHYSICAL_ASSET: {
    title: "Physical assets",
    description: "Property, vehicles & valuables with ownership notes and deeds.",
    icon: Wallet,
  },
  DIGITAL_ASSET: {
    title: "Digital assets",
    description: "Online accounts, domains & wallets. Secrets stay hidden by default.",
    icon: Wallet,
  },
};

function messageFor(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/**
 * Shared list view for the three asset classes (tasks T083 / T086 / T088).
 *
 * Everything here is persisted through `/api/v1/assets/:type`: creation runs in
 * `create_asset()`, deletion in `delete_asset()`, assignment in
 * `assign_beneficiary()`. Opening an asset goes to its detail page
 * (/assets/:type/:id), where sensitive values are revealed only after Clerk
 * re-verification server-side.
 */
export function AssetListView({ kind }: { kind: AssetKind }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const meta = ASSET_KIND_META[kind];
  const copy = COPY[kind];

  const [query, setQuery] = useState(() => searchParams.get("q") ?? "");
  const [category, setCategory] = useState<string>("all");
  const [formOpen, setFormOpen] = useState(() => searchParams.get("new") === "1");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [assignFor, setAssignFor] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Asset | null>(null);

  const search = useDeferredValue(query.trim());
  const list = useAssets(kind, {
    ...(category === "all" ? {} : { category }),
    ...(search ? { q: search } : {}),
  });
  // Only fetch the unfiltered inventory when a filter would otherwise hide part
  // of it; without one the list query already covers the whole class.
  const filtering = category !== "all" || Boolean(search);
  const everything = useAssets(kind, {}, { enabled: filtering });
  const inventory = filtering ? everything : list;

  const remove = useDeleteAsset(kind);

  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  const all = useMemo(() => inventory.data?.items ?? [], [inventory.data]);
  const ready = !inventory.isPending;

  const categories =
    kind === "FINANCIAL_ASSET"
      ? FINANCIAL_CATEGORIES
      : kind === "PHYSICAL_ASSET"
        ? PHYSICAL_CATEGORIES
        : DIGITAL_CATEGORIES;

  const assets = all.map((item) => item.asset);
  const unassignedCount = all.filter((item) => item.assignments.length === 0).length;
  const encryptedCount = assets.filter(hasSensitiveFields).length;

  const assignTarget = assignFor
    ? (rows.find((item) => item.asset.id === assignFor) ?? null)
    : null;

  const segmentsFor = (item: AssetWithAssignments) =>
    item.assignments
      .filter((assignment) => assignment.allocationPercentage)
      .map((assignment) => ({
        id: assignment.id,
        label: assignment.beneficiaryName,
        value: assignment.allocationPercentage ?? 0,
      }));

  const openForm = (asset: Asset | null) => {
    setEditing(asset);
    setFormOpen(true);
    if (searchParams.get("new") === "1") router.replace(meta.href);
  };

  const menuFor = (asset: Asset) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${asset.name}`} />}
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => router.push(assetHref(asset.kind, asset.id))}>
          <Search /> View details
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => openForm(asset)}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setAssignFor(asset.id)}>
          <KeyRound /> Assign beneficiary
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => setRemoveTarget(asset)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Assets"
        title={copy.title}
        description={copy.description}
        actions={
          <Button className="shadow-glow-blue" onClick={() => openForm(null)}>
            <Plus data-icon="inline-start" />
            Add asset
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Recorded"
          value={ready ? (inventory.data?.total ?? assets.length) : "—"}
          icon={copy.icon}
          accent="blue"
        />
        <StatCard
          label="Estimated total"
          value={
            ready
              ? (() => {
                  const totals = new Map<string, number>();
                  for (const item of assets) {
                    if (item.estimatedValue === null) continue;
                    const code = item.currency || "INR";
                    totals.set(code, (totals.get(code) ?? 0) + item.estimatedValue);
                  }
                  if (totals.size === 0) return formatCompactCurrency(0);
                  if (totals.size === 1) {
                    const [currency, amount] = [...totals.entries()][0]!;
                    return formatCompactCurrency(amount, currency);
                  }
                  return [...totals.entries()]
                    .map(([currency, amount]) => formatCompactCurrency(amount, currency))
                    .join(" + ");
                })()
              : "—"
          }
          hint="Grouped by currency"
          accent="blue"
        />
        <StatCard
          label="Unassigned"
          value={ready ? unassignedCount : "—"}
          hint={encryptedCount ? `${encryptedCount} with encrypted fields` : "All values plain"}
          accent={unassignedCount ? "warning" : "success"}
        />
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search assets"
            className="pl-8"
            aria-label="Search assets"
          />
        </div>
        <Tabs
          value={category}
          onValueChange={(value) => setCategory(String(value))}
          className="max-w-full"
        >
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="all">All</TabsTrigger>
            {categories.map((entry) => (
              <TabsTrigger key={entry.value} value={entry.value}>
                {entry.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {list.isError ? (
        <ErrorState
          title="Could not load these assets"
          description={messageFor(list.error, "Please try again in a moment.")}
          correlationId={list.error instanceof ApiError ? list.error.correlationId : undefined}
          onRetry={() => void list.refetch()}
        />
      ) : list.isPending ? (
        <GridSkeleton />
      ) : rows.length === 0 ? (
        search || category !== "all" ? (
          <EmptyState
            compact
            icon={Search}
            title="No matches"
            description="Try a different search or category."
          />
        ) : (
          <EmptyState
            icon={copy.icon}
            title={`No ${copy.title.toLowerCase()} yet`}
            description="Add assets to assign beneficiaries and include them in your plan."
            action={
              <Button onClick={() => openForm(null)}>
                <Plus data-icon="inline-start" />
                Add your first asset
              </Button>
            }
          />
        )
      ) : (
        <StaggerGrid className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((item) => (
            <StaggerItem key={item.asset.id}>
              <AssetCard
                asset={item.asset}
                allocation={segmentsFor(item)}
                onOpen={() => router.push(assetHref(item.asset.kind, item.asset.id))}
                menu={menuFor(item.asset)}
              />
            </StaggerItem>
          ))}
        </StaggerGrid>
      )}

      {formOpen && (
        <AssetFormSheet kind={kind} open={formOpen} onOpenChange={setFormOpen} asset={editing} />
      )}

      {assignFor && (
        <AssignAssetDialog
          open
          onOpenChange={(open) => !open && setAssignFor(null)}
          kind={kind}
          assetId={assignFor}
          assetName={assignTarget?.asset.name}
          assignments={assignTarget?.assignments ?? []}
          remainingPercentage={assignTarget?.remainingPercentage ?? 100}
        />
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={`Delete ${removeTarget?.name ?? "asset"}?`}
        description="Removes the asset, its assignments, and document links. Audit log stays."
        confirmLabel="Delete asset"
        variant="destructive"
        onConfirm={async () => {
          if (!removeTarget) return;
          try {
            await remove.mutateAsync(removeTarget.id);
            toast.success(`${removeTarget.name} deleted`);
          } catch (error) {
            toast.error(messageFor(error, "Could not delete this asset."));
          }
        }}
      />
    </div>
  );
}
