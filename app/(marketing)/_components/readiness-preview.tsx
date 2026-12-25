"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, RotateCcw } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/status-badge";
import { Tilt3DCard } from "@/components/shared/tilt-3d-card";
import { cn } from "@/lib/utils";

interface CheckItem {
  id: string;
  label: string;
  weight: number;
  nextHint: string;
}

const ITEMS: CheckItem[] = [
  { id: "will", label: "Will plan drafted", weight: 25, nextHint: "Start the 7-step plan" },
  { id: "docs", label: "Key documents uploaded", weight: 15, nextHint: "Upload deeds & IDs" },
  {
    id: "assets",
    label: "Assets & accounts listed",
    weight: 15,
    nextHint: "Add bank & digital assets",
  },
  {
    id: "beneficiaries",
    label: "Beneficiaries assigned",
    weight: 20,
    nextHint: "Map who gets what",
  },
  { id: "dms", label: "Dead Man’s Switch on", weight: 15, nextHint: "Set check-in schedule" },
  {
    id: "packet",
    label: "Emergency Packet ready",
    weight: 10,
    nextHint: "Print First 48h sheet",
  },
];

const RING_RADIUS = 54;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

/**
 * Interactive Family Readiness Simulator (pure CSS SVG ring, zero extra deps,
 * zero continuous animation loops — silky 60fps on every device).
 */
export function ReadinessPreview() {
  const [checked, setChecked] = useState<string[]>(["will", "docs", "assets"]);

  const score = ITEMS.reduce((sum, item) => sum + (checked.includes(item.id) ? item.weight : 0), 0);
  const nextItem = ITEMS.find((item) => !checked.includes(item.id)) ?? null;
  const strokeOffset = RING_CIRC - (score / 100) * RING_CIRC;

  const tone = score >= 85 ? "success" : score >= 50 ? "info" : "warning";
  const statusLabel =
    score === 100
      ? "Family ready"
      : score >= 75
        ? "Well protected"
        : score >= 45
          ? "In progress"
          : "Just started";

  const toggle = (id: string) => {
    setChecked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  return (
    <section
      id="readiness"
      aria-label="Interactive family readiness check"
      className="mx-auto w-full max-w-7xl scroll-mt-24 px-6 py-20"
    >
      <Tilt3DCard maxTilt={3.5} className="rounded-xl">
        <div className="lv-emerald-beam relative scroll-reveal-3d overflow-hidden rounded-xl border border-success/25 p-6 glass sm:p-10">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                "radial-gradient(48% 70% at 100% 0%, color-mix(in oklch, var(--success) 18%, transparent), transparent 72%), radial-gradient(42% 65% at 0% 100%, color-mix(in oklch, var(--brand-blue) 14%, transparent), transparent 72%)",
            }}
          />
          <div className="relative grid gap-8 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:gap-12">
            {/* Score Ring */}
            <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left lg:flex-col lg:text-center">
              <div className="relative flex size-36 shrink-0 items-center justify-center">
                <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden>
                  <defs>
                    <linearGradient id="lv-readiness-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="var(--brand-blue)" />
                      <stop offset="100%" stopColor="var(--success)" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="64"
                    cy="64"
                    r={RING_RADIUS}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="8"
                    className="text-muted/60"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r={RING_RADIUS}
                    fill="none"
                    stroke={
                      score === 100
                        ? "var(--success)"
                        : score >= 50
                          ? "url(#lv-readiness-grad)"
                          : "var(--warning)"
                    }
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRC}
                    strokeDashoffset={strokeOffset}
                    className="transition-[stroke-dashoffset,stroke] duration-300 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-heading text-3xl font-semibold tracking-tight tabular-nums">
                    {score}%
                  </span>
                  <span className="text-[11px] text-muted-foreground">readiness</span>
                </div>
              </div>
              <div className="space-y-2.5">
                <StatusBadge tone={tone}>{statusLabel}</StatusBadge>
                <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  How ready is your legacy?
                </h2>
                <p className="max-w-sm text-sm text-muted-foreground">
                  {nextItem ? `Next step: ${nextItem.nextHint}.` : "Every essential is covered."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1 sm:justify-start lg:justify-center">
                  <Link
                    href="/sign-up"
                    className={cn(
                      buttonVariants({ size: "sm" }),
                      "min-h-10 bg-gradient-brand md:min-h-8",
                    )}
                  >
                    Build my real score
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setChecked(checked.length === ITEMS.length ? [] : ITEMS.map((i) => i.id))
                    }
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-glass-border bg-surface/40 px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:min-h-8"
                  >
                    <RotateCcw className="size-3" aria-hidden />
                    {checked.length === ITEMS.length ? "Reset" : "Check all"}
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Toggle Grid */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {ITEMS.map((item) => {
                const active = checked.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggle(item.id)}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-lg border px-4 py-3.5 text-left transition-[transform,colors,background-color,border-color] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.985]",
                      active
                        ? "border-success/35 bg-success/10 text-foreground"
                        : "border-glass-border bg-surface/35 text-muted-foreground hover:border-primary/35 hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          "flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
                          active
                            ? "border-success bg-success text-background"
                            : "border-border bg-transparent",
                        )}
                        aria-hidden
                      >
                        {active && (
                          <Check className="size-3.5 animate-in stroke-[2.5] duration-150 zoom-in-75 motion-reduce:animate-none" />
                        )}
                      </span>
                      <span className="text-sm leading-snug font-medium">{item.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                      +{item.weight}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Tilt3DCard>
    </section>
  );
}
