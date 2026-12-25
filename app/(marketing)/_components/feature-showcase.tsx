"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileLock2,
  Lock,
  Printer,
  ScrollText,
  TimerReset,
} from "lucide-react";

import { Reveal } from "@/components/shared/page-transition";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const INITIAL_WILL_SECTIONS = [
  { id: "personal", label: "Personal Information", done: true },
  { id: "family", label: "Family & Dependents", done: true },
  { id: "beneficiaries", label: "Beneficiaries", done: true },
  { id: "assets", label: "Financial, Physical & Digital Assets", done: true },
  { id: "wishes", label: "Special Wishes & Healthcare", done: false },
  { id: "witnesses", label: "Witness & Executor Contacts", done: false },
  { id: "documents", label: "Document Attachments", done: false },
];

function WillPreview() {
  const [sections, setSections] = useState(INITIAL_WILL_SECTIONS);
  const doneCount = sections.filter((section) => section.done).length;
  const percent = Math.round((doneCount / sections.length) * 100);

  const toggleSection = (id: string) => {
    setSections((prev) =>
      prev.map((section) => (section.id === id ? { ...section, done: !section.done } : section)),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">7-Step Legacy Plan</p>
          <p className="text-xs text-muted-foreground">Tap sections to toggle progress</p>
        </div>
        <StatusBadge tone={percent === 100 ? "success" : "info"}>
          {doneCount} of {sections.length} steps ({percent}%)
        </StatusBadge>
      </div>
      <Progress value={percent} aria-label={`Sample plan completion ${percent}%`}>
        <ProgressTrack className="h-2">
          <ProgressIndicator className="rounded-full bg-gradient-brand" />
        </ProgressTrack>
      </Progress>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((section) => (
          <li key={section.id}>
            <button
              type="button"
              onClick={() => toggleSection(section.id)}
              aria-pressed={section.done}
              className={cn(
                "flex min-h-10 w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                section.done
                  ? "border-success/35 bg-success/8 text-foreground"
                  : "border-border bg-surface/40 text-muted-foreground hover:border-primary/35",
              )}
            >
              {section.done ? (
                <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden />
              ) : (
                <span
                  className="size-3.5 shrink-0 rounded-full border border-muted-foreground/50"
                  aria-hidden
                />
              )}
              <span className="truncate">{section.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const DMS_STAGES = [
  { label: "Active", detail: "Monitoring on. Reminders arrive before check-in." },
  { label: "Check-in due", detail: "One verified check-in resets your timer." },
  { label: "Grace period", detail: "Extra buffer — recover instantly with 2FA." },
  { label: "Escalating", detail: "Warning emailed. Nothing released yet." },
  { label: "Release ready", detail: "Only after zero recovery response." },
];

function SwitchPreview() {
  const [selectedStage, setSelectedStage] = useState(0);
  const current = DMS_STAGES[selectedStage] ?? DMS_STAGES[0];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Dead Man’s Switch</p>
          <p className="text-xs text-muted-foreground">Tap a stage to inspect</p>
        </div>
        <StatusBadge tone={selectedStage >= 3 ? "warning" : "success"}>{current.label}</StatusBadge>
      </div>
      <ol className="grid grid-cols-3 gap-2.5 sm:flex sm:items-center sm:gap-2">
        {DMS_STAGES.map((stage, index) => {
          const active = index === selectedStage;
          return (
            <li key={stage.label} className="flex-1">
              <button
                type="button"
                onClick={() => setSelectedStage(index)}
                className="flex w-full flex-col items-center gap-1.5 rounded-lg p-1.5 text-center transition-colors outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    "flex size-8 items-center justify-center rounded-full border text-xs font-semibold transition-colors",
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : index < selectedStage
                        ? "border-success/50 bg-success/10 text-success"
                        : "border-border text-muted-foreground",
                  )}
                >
                  {index + 1}
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-tight",
                    active ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {stage.label}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
        {current.detail}
      </p>
    </div>
  );
}

function VaultPreview() {
  const files = [
    {
      name: "Will_Draft_v2.pdf",
      meta: "Versioned · Server-verified PDF",
      tone: "success" as const,
      label: "Private bucket",
    },
    {
      name: "Property_Deed.zk.txt",
      meta: "Zero-knowledge encrypted before upload",
      tone: "info" as const,
      label: "AES-GCM ZK",
    },
    {
      name: "Identity_Records.pdf",
      meta: "Scoped sharing · signed URL expiry",
      tone: "success" as const,
      label: "Audited",
    },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Secure Document Vault · architecture preview</p>
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Lock className="size-3.5 text-success" aria-hidden /> Private bucket
        </span>
      </div>
      <ul className="space-y-2">
        {files.map((file) => (
          <li
            key={file.name}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="icon-tile size-8 shrink-0 rounded-md text-primary">
                <FileLock2 className="size-4" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="truncate text-xs text-muted-foreground">{file.meta}</p>
              </div>
            </div>
            <StatusBadge tone={file.tone}>{file.label}</StatusBadge>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EmergencyPacketPreview() {
  const rows = [
    { label: "First 48h guide", value: "Trusted contacts & step order", tone: "success" as const },
    { label: "Original papers", value: "Home safe · Bank locker note", tone: "info" as const },
    { label: "Digital wishes", value: "Google, Apple ID, GitHub", tone: "info" as const },
    { label: "Secrets excluded", value: "Zero passwords or PINs", tone: "success" as const },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Family Emergency Packet</p>
        <StatusBadge tone="success">Print / PDF ready</StatusBadge>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-col gap-1 rounded-lg border border-glass-border bg-surface/40 px-3.5 py-2.5"
          >
            <span className="text-[11px] font-medium text-muted-foreground">{row.label}</span>
            <span className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
              {row.value}
              <CheckCircle2
                className={cn(
                  "size-3.5 shrink-0",
                  row.tone === "success" ? "text-success" : "text-primary",
                )}
                aria-hidden
              />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FeatureShowcase() {
  const [tab, setTab] = useState("will");
  return (
    <section className="mx-auto w-full max-w-7xl px-6 py-20 cv-auto">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <Reveal variant="left">
          <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
            Built for clarity
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Every protection made legible
          </h2>
          <p className="mt-4 leading-7 text-muted-foreground">
            Clear progress across your plan, vault, and emergency rules.
          </p>
          <Link
            href="/sign-up"
            className={cn(buttonVariants({ variant: "outline" }), "group mt-8")}
          >
            Open your own vault
            <ArrowRight
              className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
              aria-hidden
            />
          </Link>
        </Reveal>
        <Reveal variant="right" delay={0.1}>
          <div className="lv-emerald-beam rounded-xl">
            <Card className="glass-highlight scroll-reveal-3d overflow-hidden border-success/25 py-0 glass">
              <div className="flex items-center justify-between border-b border-glass-border bg-surface/70 px-4 py-2.5">
                <div className="flex items-center gap-1.5" aria-hidden>
                  <span className="size-2.5 rounded-full bg-destructive/60" />
                  <span className="size-2.5 rounded-full bg-warning/60" />
                  <span className="size-2.5 rounded-full bg-success/60" />
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  LegacyVault · Interactive preview
                </span>
              </div>
              <CardContent className="p-4 sm:p-6">
                <Tabs value={tab} onValueChange={setTab} className="gap-5">
                  <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4">
                    <TabsTrigger value="will" className="min-h-10 gap-1.5">
                      <ScrollText className="size-3.5" aria-hidden />
                      Will plan
                    </TabsTrigger>
                    <TabsTrigger value="switch" className="min-h-10 gap-1.5">
                      <TimerReset className="size-3.5" aria-hidden />
                      Switch
                    </TabsTrigger>
                    <TabsTrigger value="vault" className="min-h-10 gap-1.5">
                      <FileLock2 className="size-3.5" aria-hidden />
                      Vault
                    </TabsTrigger>
                    <TabsTrigger value="packet" className="min-h-10 gap-1.5">
                      <Printer className="size-3.5" aria-hidden />
                      ICE Packet
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="will" className="animate-fade-in">
                    <WillPreview />
                  </TabsContent>
                  <TabsContent value="switch" className="animate-fade-in">
                    <SwitchPreview />
                  </TabsContent>
                  <TabsContent value="vault" className="animate-fade-in">
                    <VaultPreview />
                  </TabsContent>
                  <TabsContent value="packet" className="animate-fade-in">
                    <EmergencyPacketPreview />
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
