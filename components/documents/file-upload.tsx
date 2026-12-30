"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileUp,
  Loader2,
  Lock,
  RotateCcw,
  UploadCloud,
  X,
  XCircle,
} from "lucide-react";

import { ProgressLine } from "@/components/shared/operation-progress";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/format";
import {
  acceptAttribute,
  describeAcceptedTypes,
  maxBytesFor,
  type UploadKind as ServerUploadKind,
} from "@/lib/uploads/file-types";
import { cn } from "@/lib/utils";

export type UploadKind = "document" | "video";

export function serverKind(kind: UploadKind): ServerUploadKind {
  return kind === "video" ? "VIDEO" : "DOCUMENT";
}

/**
 * Where one file is. `ready` has passed the browser pre-check; everything after
 * it is driven by real server responses — a stage is only marked done once the
 * server has confirmed it.
 */
export type UploadItemStage =
  | "ready"
  | "invalid"
  | "validating"
  | "uploading"
  | "saving"
  | "done"
  | "rejected"
  | "failed"
  | "cancelled";

export type UploadStep = "validate" | "upload" | "check" | "store";

export interface UploadItem {
  id: string;
  file: File;
  stage: UploadItemStage;
  progress: number;
  error: string | null;
  /** The step the failure happened at, so the checklist marks the right one. */
  failedAt: UploadStep | null;
  /** True once the bytes have reached private storage. */
  uploaded: boolean;
  /** The server holds the bytes, unpromoted, and completing again may succeed. */
  retryable: boolean;
  uploadId: string | null;
}

export function newUploadItem(file: File, invalidReason: string | null): UploadItem {
  return {
    id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    stage: invalidReason ? "invalid" : "ready",
    progress: 0,
    error: invalidReason,
    failedAt: null,
    uploaded: false,
    retryable: false,
    uploadId: null,
  };
}

interface DropZoneProps {
  kind: UploadKind;
  multiple?: boolean;
  disabled?: boolean;
  onSelect: (files: File[]) => void;
  className?: string;
}

const MOBILE_VIEWPORT_QUERY = "(max-width: 767px)";

function subscribeMobileViewport(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getMobileViewport(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}

/** Drag-and-drop zone with a keyboard-reachable file picker. */
export function FileDropZone({
  kind,
  multiple = false,
  disabled,
  onSelect,
  className,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const isMobile = useSyncExternalStore(subscribeMobileViewport, getMobileViewport, () => false);
  const accepted = serverKind(kind);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const list = Array.from(files ?? []);
      if (list.length) onSelect(multiple ? list : list.slice(0, 1));
    },
    [multiple, onSelect],
  );

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      aria-label={`Choose ${multiple ? `${kind}s` : `a ${kind}`} to upload`}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(event) => {
        if (disabled) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) handleFiles(event.dataTransfer.files);
      }}
      className={cn(
        "group relative flex cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border-2 border-dashed px-6 py-9 text-center transition-[border-color,background-color,box-shadow,transform] duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        dragging
          ? "scale-[1.01] border-primary bg-primary/10 shadow-glow-blue"
          : "border-glass-border bg-surface/40 hover:border-primary/50 hover:bg-primary/5",
        disabled && "cursor-not-allowed opacity-60 hover:border-border hover:bg-transparent",
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(50%_100%_at_50%_0%,color-mix(in_oklch,var(--brand-blue)_14%,transparent),transparent)]"
      />
      <span className="relative flex size-14 items-center justify-center rounded-2xl bg-gradient-brand text-primary-foreground shadow-cta transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:scale-105 motion-reduce:transition-none">
        <UploadCloud
          className={cn("size-7 transition-transform duration-300", dragging && "-translate-y-0.5")}
          aria-hidden
        />
      </span>
      <div className="relative">
        <p className="text-sm font-medium">
          {dragging ? (
            "Release to add to your vault"
          ) : (
            <>
              Drop {multiple ? `${kind}s` : `a ${kind}`} here, or{" "}
              <span className="text-primary underline-offset-4 group-hover:underline">
                click to browse
              </span>
            </>
          )}
        </p>
        <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-1.5 text-xs text-muted-foreground">
          <Lock className="size-3 text-success" aria-hidden />
          Private storage · {describeAcceptedTypes(accepted)} · up to{" "}
          {formatBytes(maxBytesFor(accepted))}
          {multiple ? " each" : ""}
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={acceptAttribute(accepted)}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {kind === "document" && isMobile && (
        <>
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              handleFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            className="relative mt-1"
            onClick={(event) => {
              event.stopPropagation();
              cameraRef.current?.click();
            }}
          >
            <Camera aria-hidden />
            Take photo
          </Button>
        </>
      )}
    </div>
  );
}

type StepState = "done" | "active" | "failed" | "pending";

function stepState(item: UploadItem, step: UploadStep): StepState {
  if (item.failedAt === step || (step === "check" && item.failedAt === "validate")) {
    return "failed";
  }
  if (step === "check" && (item.stage === "validating" || item.stage === "saving")) {
    return "active";
  }
  if (step === "store" && (item.stage === "uploading" || item.stage === "saving")) {
    return "active";
  }
  switch (step) {
    case "validate":
      return item.uploadId ? "done" : "pending";
    case "upload":
      return item.uploaded ? "done" : "pending";
    case "check":
      return item.uploaded || item.stage === "done" ? "done" : "pending";
    case "store":
      return item.stage === "done" ? "done" : "pending";
  }
}

function StepIcon({ state }: { state: StepState }) {
  if (state === "done") return <CheckCircle2 className="size-4 text-success" aria-hidden />;
  if (state === "failed") return <XCircle className="size-4 text-destructive" aria-hidden />;
  if (state === "active") {
    return (
      <Loader2
        className="size-4 animate-spin text-primary motion-reduce:animate-none"
        aria-hidden
      />
    );
  }
  return <span className="size-4 rounded-full border border-muted-foreground/40" aria-hidden />;
}

interface UploadItemCardProps {
  item: UploadItem;
  onCancel: () => void;
  onRetry: () => void;
  onRemove: () => void;
}

const STATUS_TEXT: Record<UploadItemStage, string> = {
  ready: "Ready to upload",
  invalid: "Not accepted",
  validating: "Checking file size and type…",
  uploading: "Adding to your private vault…",
  saving: "Checking and saving…",
  done: "Stored privately",
  rejected: "Rejected",
  failed: "Upload failed",
  cancelled: "Cancelled",
};

/** One file's journey: file checks → stored in vault (or cancelled / failed). */
export function UploadItemCard({ item, onCancel, onRetry, onRemove }: UploadItemCardProps) {
  const steps = {
    check: stepState(item, "check"),
    store: stepState(item, "store"),
  };
  const busy = item.stage === "validating" || item.stage === "uploading" || item.stage === "saving";
  const showSteps =
    item.stage !== "ready" && item.stage !== "invalid" && item.stage !== "cancelled";
  // A number only once real bytes are reported moving — a fast upload often
  // finishes before the first progress event, and "0%" over an empty bar reads
  // as nothing happening. Held below 100 until storage confirms the transfer.
  const percent =
    item.stage === "uploading" && item.progress > 0 ? Math.min(item.progress, 99) : null;
  const headline =
    item.stage === "saving"
      ? "Checking and saving…"
      : percent === null
        ? "Preparing upload…"
        : "Uploading…";

  return (
    <li
      className={cn(
        "animate-in space-y-3 rounded-2xl border p-4 transition-colors duration-300 fade-in-0 slide-in-from-bottom-1",
        item.stage === "done" && "border-success/30 bg-success/5",
        (item.stage === "failed" || item.stage === "rejected" || item.stage === "invalid") &&
          "border-destructive/30 bg-destructive/5",
        !["done", "failed", "rejected", "invalid"].includes(item.stage) &&
          "border-glass-border bg-surface/40",
      )}
      aria-busy={busy}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "icon-tile size-10 rounded-xl transition-colors duration-300",
            item.stage === "done"
              ? "text-success"
              : item.stage === "failed" || item.stage === "rejected" || item.stage === "invalid"
                ? "text-destructive"
                : "text-primary",
          )}
        >
          {item.stage === "done" ? (
            <CheckCircle2 className="size-5 animate-in duration-300 zoom-in-50" aria-hidden />
          ) : (
            <FileUp className="size-5" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.file.name}</p>
          <p className="text-xs text-muted-foreground">
            {formatBytes(item.file.size)}
            {/* While the card below narrates the live stage, showing it again next
                to the name just looks like the removed steps came back. Keep the
                one live region for screen readers; sighted users see the card. */}
            {busy ? (
              <span role="status" className="sr-only">
                {STATUS_TEXT[item.stage]}
              </span>
            ) : (
              <>
                {" · "}
                <span role="status">{STATUS_TEXT[item.stage]}</span>
              </>
            )}
          </p>
        </div>
        {busy ? (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${item.file.name}`}
            onClick={onRemove}
          >
            <X />
          </Button>
        )}
      </div>

      {/* Bytes in transit have a real percentage; the work before and after
          them does not, so that shows activity without a number. */}
      {busy && (
        <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium">{headline}</span>
            {percent !== null && (
              <span className="font-heading font-semibold text-primary tabular-nums" aria-hidden>
                {percent}%
              </span>
            )}
          </div>
          <ProgressLine label={`${headline.replace("…", "")} ${item.file.name}`} value={percent} />
        </div>
      )}

      {showSteps && (
        <ol
          className="grid gap-1.5 rounded-xl border border-border/60 bg-background/30 p-3 sm:grid-cols-2"
          aria-label={`Progress for ${item.file.name}`}
        >
          <li className="flex items-center gap-2 text-sm">
            <StepIcon state={steps.check} />
            <span className={cn(steps.check === "active" && "font-medium")}>
              {steps.check === "active"
                ? "Checking file size and type…"
                : steps.check === "failed"
                  ? item.retryable
                    ? "Could not finish saving"
                    : "File checks failed"
                  : "File size and type checked"}
            </span>
          </li>
          <li className="flex items-center gap-2 text-sm">
            <StepIcon state={steps.store} />
            <span>Added to your private vault</span>
          </li>
        </ol>
      )}

      {item.stage === "done" && (
        <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
          Stored privately. It opens only through short-lived signed links.
        </p>
      )}

      {item.error && (
        <div
          role="alert"
          className="flex flex-wrap items-start gap-2 rounded-lg border border-destructive/30 bg-background/60 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">{item.error}</p>
          {item.retryable && (
            <Button size="sm" variant="outline" onClick={onRetry} className="ml-auto">
              <RotateCcw aria-hidden /> Retry
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
