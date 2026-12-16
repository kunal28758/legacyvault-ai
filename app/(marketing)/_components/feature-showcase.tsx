"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileLock2, Lock, ScrollText, TimerReset } from "lucide-react";

import { Reveal } from "@/components/shared/page-transition";
import { StatusBadge } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress, ProgressIndicator, ProgressTrack } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

function WillPreview() {
  const sections = [
    { label: "Personal Details", done: true },
    { label: "Family Information", done: true },
    { label: "Beneficiaries", done: true },
    { label: "Financial Assets", done: true },
    { label: "Physical Assets", done: true },
    { label: "Digital Assets", done: false },
    { label: "Witness Details", done: false },
    { label: "Special Wishes", done: false },
    { label: "Document Attachments", done: false },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Legacy plan · draft v1</p>
          <p className="text-xs text-muted-foreground">Auto-saved 2 minutes ago</p>
        </div>
        <StatusBadge tone="info">Step 6 of 11</StatusBadge>
      </div>
      <Progress value={56} aria-label="Plan completion 56%">
        <ProgressTrack className="h-2">
          <ProgressIndicator className="rounded-full bg-gradient-brand" />
        </ProgressTrack>
      </Progress>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {sections.map((section) => (
          <li
            key={section.label}
            className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs"
          >
            {section.done ? (
              <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden />
            ) : (
              <span
                className="size-3.5 shrink-0 rounded-full border border-muted-foreground/50"
                aria-hidden
              />
            )}
            <span className={cn(!section.done && "text-muted-foreground")}>{section.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SwitchPreview() {
  const stages = ["Active", "Check-in due", "Grace period", "Escalating", "Release ready"];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Dead Man’s Switch</p>
          <p className="text-xs text-muted-foreground">
            Next check-in in 3 days · 2 trusted contacts
          </p>
        </div>
        <StatusBadge tone="success" pulse>
          Active
        </StatusBadge>
      </div>
      <ol className="grid grid-cols-3 gap-3 sm:flex sm:items-center sm:gap-2">
        {stages.map((stage, index) => (
          <li key={stage} className="flex flex-1 flex-col items-center gap-1.5 text-center">
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-full border text-xs font-semibold",
                index === 0
                  ? "border-success bg-success/15 text-success"
                  : "border-border text-muted-foreground",
              )}
            >
              {index + 1}
            </span>
            <span className="text-[11px] leading-tight text-muted-foreground">{stage}</span>
          </li>
        ))}
      </ol>
      <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground">
        You can recover at every stage — with re-verification — and nothing is released until the
        final step.
      </p>
    </div>
  );
}

function VaultPreview() {
  const files = [
    {
      name: "Will_Draft_v2.pdf",
      meta: "482 KB · 2 versions",
      tone: "success" as const,
      label: "Stored",
    },
    {
      name: "Palm_Residency_Sale_Deed.pdf",
      meta: "6.3 MB · shared with 1",
      tone: "success" as const,
      label: "Shared",
    },
    {
      name: "Identity_Documents.pdf",
      meta: "2.0 MB · just uploaded",
      tone: "info" as const,
      label: "Uploading",
    },
  ];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Secure Document Vault</p>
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
            <StatusBadge tone={file.tone} className="shrink-0">
              {file.label}
            </StatusBadge>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FeatureShowcase() {
  const [tab, setTab] = useState("will");
  const copy: Record<string, { title: string; body: string; bullets: string[] }> = {
    will: {
      title: "A guided will, not a giant form",
      body: "Eleven focused steps with auto-save, completion indicators and a review that lists exactly what is missing before you finalize.",
      bullets: [
        "Drafts stay drafts until you confirm",
        "Every finalized version is preserved",
        "Acknowledge gaps instead of being blocked",
      ],
    },
    switch: {
      title: "Release only when it should happen",
      body: "A data-driven schedule with staged escalation, a health check on the scheduler itself and recovery at every stage.",
      bullets: [
        "Scoped release to trusted contacts",
        "Reminder → grace → escalation → release",
        "Re-verified recovery, always audited",
      ],
    },
    vault: {
      title: "Documents nobody else can reach",
      body: "Files go straight to private storage, are checked for size and type before they join your vault, and are served only through short-lived signed links.",
      bullets: [
        "Type, size and magic-byte validation",
        "Version history and folders",
        "Per-document sharing with beneficiaries",
      ],
    },
  };
  return (
    <section
      id="showcase"
      className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-16 cv-auto sm:px-6 sm:py-20"
    >
      <Reveal className="max-w-2xl">
        <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
          Feature showcase
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Designed to feel calm while doing serious work
        </h2>
      </Reveal>
      <Tabs value={tab} onValueChange={(value) => setTab(String(value))} className="mt-10 gap-6">
        <TabsList className="h-auto flex-wrap p-1 glass">
          <TabsTrigger value="will" className="min-h-10 px-4 sm:min-h-9">
            <ScrollText /> Digital Will
          </TabsTrigger>
          <TabsTrigger value="switch" className="min-h-10 px-4 sm:min-h-9">
            <TimerReset /> Dead Man’s Switch
          </TabsTrigger>
          <TabsTrigger value="vault" className="min-h-10 px-4 sm:min-h-9">
            <FileLock2 /> Document Vault
          </TabsTrigger>
        </TabsList>
        {(["will", "switch", "vault"] as const).map((key) => (
          <TabsContent key={key} value={key}>
            <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
              <div className="space-y-5">
                <h3 className="text-2xl font-semibold tracking-tight">{copy[key].title}</h3>
                <p className="text-muted-foreground">{copy[key].body}</p>
                <ul className="space-y-2">
                  {copy[key].bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2 text-sm">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                      {bullet}
                    </li>
                  ))}
                </ul>
                <Link
                  href="/sign-up"
                  className={cn(buttonVariants({ variant: "outline" }), "glass")}
                >
                  Try it in your workspace
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
              <Card className="glass-highlight glass-strong">
                <CardContent className="p-4 sm:p-6">
                  {key === "will" && <WillPreview />}
                  {key === "switch" && <SwitchPreview />}
                  {key === "vault" && <VaultPreview />}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
