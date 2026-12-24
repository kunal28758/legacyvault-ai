"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Mic, Sparkles, X } from "lucide-react";

import { AIChat } from "@/components/ai/ai-chat";
import { Button } from "@/components/ui/button";
import { useIsReverificationOpen } from "@/hooks/use-reverified-action";
import { useAIAvailability } from "@/hooks/use-ai";
import { useProfile } from "@/hooks/use-profile";
import { invalidateCopilotQueries } from "@/lib/client/copilot-invalidation";
import { extractUserFirstName } from "@/lib/client/speech";

const DEFAULT_SUGGESTIONS = [
  "Generate my will draft with my saved beneficiaries",
  "Add a beneficiary to my vault",
  "Add a bank account asset",
  "Record a Dead Man's Switch check-in",
];

export function suggestionsForPath(pathname: string): string[] {
  if (pathname.startsWith("/documents")) {
    return [
      "Summarize my latest uploaded document",
      "Compare two documents in my vault",
      "Share a document with a beneficiary",
      "Ask a question about my insurance document",
    ];
  }
  if (pathname.startsWith("/legacy-plan") || pathname.startsWith("/ai/will-generator")) {
    return [
      "Confirm my latest AI will draft",
      "Download formatted Legacy Plan PDF",
      "Invite my legal advisor for review",
      "Record a Dead Man's Switch check-in",
    ];
  }
  if (pathname.startsWith("/video-legacy")) {
    return [
      "Assign a video message to my beneficiary",
      "Open Beneficiaries",
      "Generate my will draft with my saved beneficiaries",
      "Show my unread notifications",
    ];
  }
  if (pathname.startsWith("/settings")) {
    return [
      "Download my full vault export (.xlsx)",
      "Read my unread notifications",
      "Record a Dead Man's Switch check-in",
      "Open Action Centre",
    ];
  }
  if (pathname.startsWith("/assets")) {
    return [
      "Add a financial bank account asset worth 500000 INR",
      "Assign an existing asset to my beneficiary",
      "Generate my will draft with my saved beneficiaries",
      "Open Beneficiaries",
    ];
  }
  if (pathname.startsWith("/beneficiaries")) {
    return [
      "Add a beneficiary to my vault",
      "Send a portal invite to a beneficiary",
      "Assign an asset to my beneficiary",
      "Configure a beneficiary as emergency contact",
    ];
  }
  if (pathname.startsWith("/emergency-access")) {
    return [
      "Configure a beneficiary as my emergency contact",
      "Approve verified emergency access request",
      "Open Beneficiaries",
      "Read my unread notifications",
    ];
  }
  if (pathname.startsWith("/life-events")) {
    return [
      "Record a property purchase life event",
      "Record marriage as a life event",
      "Generate a fresh will draft",
      "Open Action Centre",
    ];
  }
  if (pathname.startsWith("/notifications")) {
    return [
      "Show my unread notifications",
      "Mark all notifications as read",
      "Record a Dead Man's Switch check-in",
      "Open Dashboard",
    ];
  }
  if (pathname.startsWith("/dead-man-switch")) {
    return [
      "Record a Dead Man's Switch check-in",
      "Pause my Dead Man's Switch",
      "Cancel release escalation",
      "Generate my will draft",
    ];
  }
  return DEFAULT_SUGGESTIONS;
}

interface GlobalVoiceCopilotProps {
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
}

/**
 * Floating global voice & action Copilot mounted across all dashboard pages
 * except `/ai` (where the full-screen Copilot lives).
 *
 * Uses a floating bottom-right launcher on `sm+` viewports, a mobile-header
 * trigger + bottom-sheet layout on `< sm`, and fetches AI availability lazily
 * only once opened. Shortcut: `Ctrl+.` / `⌘+.`.
 */
export function GlobalVoiceCopilot({
  open: controlledOpen,
  onOpenChange,
}: GlobalVoiceCopilotProps) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [actionMode, setActionMode] = useState(true);

  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(open) : next;
      if (controlledOpen === undefined) setUncontrolledOpen(resolved);
      onOpenChange?.(resolved);
    },
    [controlledOpen, onOpenChange, open],
  );

  const availability = useAIAvailability({ enabled: open });
  const profile = useProfile({ enabled: open });
  const firstName = extractUserFirstName(profile.data?.name);
  const reverificationOpen = useIsReverificationOpen();
  const hidden = pathname === "/ai";

  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === "Escape" && open && !reverificationOpen) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hidden, open, reverificationOpen, setOpen]);

  if (hidden) return null;

  const configured = availability.data?.configured ?? true;
  const unavailableReason = availability.isError
    ? "AI availability could not be checked right now."
    : availability.isSuccess && !configured
      ? "AI features are not configured in this environment."
      : null;

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Global Voice Copilot"
          className="fixed inset-x-0 bottom-0 z-50 flex h-[min(82dvh,calc(100dvh-1rem))] flex-col overflow-hidden rounded-t-2xl border-t border-brand-purple/35 bg-background/95 shadow-elevated backdrop-blur-xl sm:inset-x-auto sm:right-4 sm:bottom-20 sm:h-[min(74dvh,36rem)] sm:w-[min(92vw,28rem)] sm:rounded-2xl sm:border"
        >
          <header className="flex items-center justify-between gap-2 border-b border-border/80 bg-surface/70 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-ai text-white shadow-glow-purple">
                <Sparkles className="size-3.5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="truncate font-heading text-sm font-semibold">Voice Copilot</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  Speak or type commands from any page
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-8 sm:min-h-6 sm:px-2 sm:text-xs"
                nativeButton={false}
                render={<Link href="/ai?mode=actions" onClick={() => setOpen(false)} />}
              >
                Full view <ArrowUpRight className="size-3" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Close Voice Copilot"
                onClick={() => setOpen(false)}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <AIChat
              className="min-h-0 flex-1"
              endpoint="/ai/assistant/message"
              commandEndpoint="/ai/assistant/command"
              currentPath={pathname}
              actionMode={actionMode}
              onActionModeChange={setActionMode}
              enableVoiceLanguageSwitch
              enableVoiceReplies
              onNavigate={(route) => {
                setOpen(false);
                router.push(route);
              }}
              onActionExecuted={(kind) => invalidateCopilotQueries(queryClient, kind)}
              buildBody={(message, history, attachmentIds) => ({
                message,
                history,
                attachmentIds,
              })}
              suggestions={suggestionsForPath(pathname)}
              placeholder="Speak or type: 'Meri will banao', 'Add beneficiary'…"
              userName={profile.data?.name}
              emptyTitle={
                firstName
                  ? `Hey ${firstName}, speak or type a command`
                  : "Speak or command anything"
              }
              emptyDescription="Speak or type any command — always confirm before saving."
              unavailableReason={unavailableReason}
            />
          </div>
        </section>
      )}

      <div className="fixed right-4 bottom-4 z-40 hidden sm:block">
        <Button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={open ? "Close Voice Copilot" : "Open Voice Copilot"}
          title="Voice Copilot (Ctrl+. / Cmd+.)"
          className="h-11 gap-2 rounded-full bg-gradient-ai px-4 text-white shadow-glow-purple ring-1 ring-white/20 transition-transform hover:-translate-y-0.5 hover:brightness-110"
        >
          <Mic className="size-4" aria-hidden />
          <span className="text-xs font-semibold">Speak AI</span>
        </Button>
      </div>
    </>
  );
}
