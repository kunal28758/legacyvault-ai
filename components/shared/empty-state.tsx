import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

/** Empty state: quiet bordered container, flat icon tile, clear next step. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  compact,
}: EmptyStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface/50 text-center",
        compact ? "gap-3 px-6 py-8" : "gap-4 px-6 py-12",
        className,
      )}
    >
      <span
        className={cn(
          "icon-tile rounded-xl text-muted-foreground",
          compact ? "size-10" : "size-12",
        )}
      >
        <Icon className={compact ? "size-4" : "size-5"} aria-hidden />
      </span>
      <div className="space-y-1">
        <p className="font-heading text-base font-medium tracking-tight">{title}</p>
        {description && (
          <p className="mx-auto max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>
        )}
      </div>
      {action && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">{action}</div>
      )}
    </div>
  );
}
