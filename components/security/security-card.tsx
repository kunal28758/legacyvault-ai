import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { SecurityCheck } from "@/lib/client/security-checks";
import { cn } from "@/lib/utils";

const statusMeta: Record<
  SecurityCheck["status"],
  { label: string; icon: LucideIcon; chip: string; text: string }
> = {
  good: {
    label: "Protected",
    icon: CheckCircle2,
    chip: "bg-success/15 text-success",
    text: "text-success",
  },
  attention: {
    label: "Needs attention",
    icon: AlertTriangle,
    chip: "bg-warning/15 text-warning",
    text: "text-warning",
  },
  risk: {
    label: "At risk",
    icon: ShieldAlert,
    chip: "bg-destructive/15 text-destructive",
    text: "text-destructive",
  },
};

/** One security control: status icon + label + detail + optional action. Never colour-only. */
export function SecurityCard({
  check,
  icon: Icon,
  className,
}: {
  check: SecurityCheck;
  icon: LucideIcon;
  className?: string;
}) {
  const meta = statusMeta[check.status];
  const StatusIcon = meta.icon;
  const statusLabel = check.id === "email" && check.status === "good" ? "Verified" : meta.label;
  const pointsLabel =
    check.earned === 0
      ? `0/${check.weight} pts`
      : check.earned < check.weight
        ? `+${check.earned}/${check.weight} pts`
        : `+${check.earned} pts`;
  return (
    <Card
      className={cn(
        "glass-highlight h-full surface-interactive glass",
        check.status === "good" && "border-success/25",
        className,
      )}
    >
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <span
            className={cn(
              "icon-tile size-10 transition-transform duration-200 group-hover:scale-105",
              check.status === "good" ? "text-success" : "text-primary",
            )}
          >
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span
              title={`${check.earned} of ${check.weight} points (out of 100 total)`}
              aria-label={`${check.earned} of ${check.weight} points out of 100`}
              className="rounded-md border border-glass-border bg-surface/60 px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums"
            >
              {pointsLabel}
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
                meta.chip,
              )}
            >
              <StatusIcon className="size-3.5" aria-hidden />
              {statusLabel}
            </span>
          </div>
        </div>
        <div className="flex-1 space-y-1">
          <p className="font-medium">{check.title}</p>
          <p className="text-sm leading-6 text-muted-foreground">{check.detail}</p>
        </div>
        {check.href && (
          <Button
            variant={check.action ? "outline" : "ghost"}
            size="sm"
            className="min-h-10 w-fit sm:min-h-8"
            nativeButton={false}
            render={<Link href={check.href} />}
          >
            {check.action ?? "View"}
            <ArrowRight data-icon="inline-end" />
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
