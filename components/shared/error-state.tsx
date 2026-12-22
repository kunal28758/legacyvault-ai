"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title?: string;
  description?: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  correlationId?: string;
  className?: string;
}

/** Inline error state — informative, actionable, never leaks internals (constitution X, UX-013). */
export function ErrorState({
  title = "Something went wrong",
  description = "We could not load this section. Your data is safe — try again in a moment.",
  onRetry,
  retryLabel = "Try again",
  correlationId,
  className,
}: ErrorStateProps) {
  const [copied, setCopied] = useState(false);

  const copyReference = async () => {
    if (!correlationId) return;
    try {
      await navigator.clipboard.writeText(correlationId);
      setCopied(true);
      toast.success("Reference ID copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy reference ID");
    }
  };

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-4 rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-10 text-center",
        className,
      )}
    >
      <span className="icon-tile size-11 rounded-xl text-destructive">
        <AlertTriangle className="size-5" aria-hidden />
      </span>
      <div className="space-y-1.5">
        <p className="text-base font-medium">{title}</p>
        <p className="mx-auto max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>
        {correlationId && (
          <div className="flex items-center justify-center gap-1.5 pt-1">
            <p className="font-mono text-xs text-muted-foreground">Reference: {correlationId}</p>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Copy reference ID"
              onClick={() => void copyReference()}
            >
              {copied ? (
                <Check className="size-3 text-success" aria-hidden />
              ) : (
                <Copy className="size-3" aria-hidden />
              )}
            </Button>
          </div>
        )}
      </div>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          <RotateCcw data-icon="inline-start" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
