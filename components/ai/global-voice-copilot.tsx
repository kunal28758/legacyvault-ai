"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Mic, Sparkles, X } from "lucide-react";

import { AIChat } from "@/components/ai/ai-chat";
import { Button } from "@/components/ui/button";
import { useAIAvailability } from "@/hooks/use-ai";
import { invalidateCopilotQueries } from "@/lib/client/copilot-invalidation";

const QUICK_SUGGESTIONS = [
  "Generate my will draft with my saved beneficiaries",
  "Add a beneficiary to my vault",
  "Add a bank account asset",
  "Record a Dead Man's Switch check-in",
];

/**
 * Floating global voice & action Copilot mounted across all dashboard pages
 * except `/ai` (where the full-screen Copilot lives).
 *
 * Fetches AI availability lazily only once opened so initial page loads stay
 * silent and fast. Shortcut: `Ctrl+.` / `⌘+.`.
 */
export function GlobalVoiceCopilot() {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [actionMode, setActionMode] = useState(true);
  const availability = useAIAvailability({ enabled: open });

  const hidden = pathname === "/ai";

  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hidden, open]);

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
          aria-label="Global Voice Copilot"
          className="fixed right-4 bottom-20 z-50 flex h-[min(74vh,36rem)] w-[min(92vw,28rem)] flex-col overflow-hidden rounded-2xl border border-brand-purple/35 bg-background/95 shadow-elevated backdrop-blur-xl"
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
                size="xs"
                nativeButton={false}
                render={<Link href="/ai?mode=actions" onClick={() => setOpen(false)} />}
              >
                Full view <ArrowUpRight className="size-3" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Close Voice Copilot"
                onClick={() => setOpen(false)}
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 flex-col p-3">
            <AIChat
              className="min-h-0 flex-1"
              endpoint="/ai/assistant/message"
              commandEndpoint="/ai/assistant/command"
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
              suggestions={QUICK_SUGGESTIONS}
              placeholder="Speak or type: 'Meri will banao', 'Add beneficiary'…"
              emptyTitle="Speak or command anything"
              emptyDescription="Draft a will, add a beneficiary or asset, check in, or jump to any tool. Write actions always ask you to confirm first."
              unavailableReason={unavailableReason}
            />
          </div>
        </section>
      )}

      <div className="fixed right-4 bottom-4 z-40">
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
