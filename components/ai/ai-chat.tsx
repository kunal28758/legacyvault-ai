"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  Sparkles,
  Copy,
  Paperclip,
  RotateCcw,
  Square,
  Trash2,
  UserRound,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toast } from "sonner";

import {
  AttachmentChip,
  SentAttachmentList,
  useChatAttachments,
  type SentAttachment,
} from "@/components/ai/chat-attachments";
import { AiGeneratedLabel } from "@/components/ai/ai-disclaimer";
import { CopilotActionCard, type PendingCardHandlers } from "@/components/ai/copilot-action-card";
import { MarkdownText } from "@/components/ai/markdown-text";
import {
  VoiceInputButton,
  useSpeechRecognitionSupported,
} from "@/components/ai/voice-input-button";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { streamAI } from "@/hooks/use-ai";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ApiError, apiClient } from "@/lib/client/api-client";
import {
  VOICE_RATES,
  VOICE_STYLES,
  extractUserFirstName,
  getVoicePreviewText,
  getVoiceStylePreset,
  parseVoiceConfirmation,
  useVoicePreferences,
  useVoiceReply,
  writeVoicePreferences,
  type VoiceLang,
  type VoiceStyle,
} from "@/lib/client/speech";
import type { CopilotCommandKind, CopilotCommandResult } from "@/lib/types/ai";
import { MAX_DOCUMENT_BYTES } from "@/lib/uploads/file-types";
import {
  AI_ATTACHMENT_ACCEPT,
  AI_ATTACHMENT_TYPES_LABEL,
  MAX_CHAT_ATTACHMENTS,
  MAX_CHAT_HISTORY_TURNS,
} from "@/lib/client/ai-constants";
import type { ChatTurn } from "@/lib/validators/ai.validators";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "streaming" | "done" | "stopped" | "error";
  error?: string;
  truncated?: boolean;
  /** Files attached with this message (shown on it). */
  attachments?: SentAttachment[];
  /** Every file sent with this message, including ones carried from earlier. */
  attachmentIds?: string[];
  /** Structured action proposal returned by Copilot's command planner. */
  commandPlan?: CopilotCommandResult;
}

interface AIChatProps {
  /** Streaming endpoint under /api/v1, e.g. `/ai/assistant/message`. */
  endpoint: string;
  /** Shapes the request body from the new message, the prior turns and any attached files. */
  buildBody: (message: string, history: ChatTurn[], attachmentIds: string[]) => unknown;
  /** Optional structured command planner endpoint (e.g. `/ai/assistant/command`). */
  commandEndpoint?: string;
  /** Safe current route path for page-aware suggestions and planner context. */
  currentPath?: string;
  /** When true (and no files are attached), messages route through `commandEndpoint`. */
  actionMode?: boolean;
  onActionModeChange?: (enabled: boolean) => void;
  onNavigate?: (route: string) => void;
  onActionExecuted?: (kind: CopilotCommandKind) => void;
  enableVoiceLanguageSwitch?: boolean;
  enableVoiceReplies?: boolean;
  suggestions: string[];
  placeholder: string;
  emptyTitle: string;
  emptyDescription: string;
  /** When set, the chat is disabled and this explains why. */
  unavailableReason?: string | null;
  className?: string;
  maxHistory?: number;
  /** Lets the user attach files (uploaded to the vault first) to a message. */
  allowAttachments?: boolean;
  /** Optional logged-in display name so previews address the user personally. */
  userName?: string | null;
}

/** After this long without a word, say the request is still alive. */
const SLOW_REPLY_MS = 10_000;

function TypingDots({ reading }: { reading: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_REPLY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <span className="inline-flex items-center gap-2 py-1">
      <span className="inline-flex items-center gap-1" aria-label="AI is thinking">
        {[0, 1, 2].map((dot) => (
          <span
            key={dot}
            className="size-1.5 animate-typing rounded-full bg-brand-purple motion-reduce:animate-none"
            style={{ animationDelay: `${dot * 150}ms` }}
          />
        ))}
      </span>
      {(reading || slow) && (
        <span className="text-xs text-muted-foreground">
          {slow ? "Still working on it — this may take a little longer…" : "Reading your files…"}
        </span>
      )}
    </span>
  );
}

function defaultQuestion(count: number): string {
  return count === 1 ? "Summarize the attached file." : "Summarize the attached files.";
}

/**
 * Streaming chat (ADR-016 § 2): the conversation exists only in this
 * component's state. Each message sends at most the last N completed turns;
 * nothing is persisted on either side, and clearing the chat forgets it.
 *
 * With `allowAttachments`, files go through the vault's upload pipeline first
 * (private storage, size and type checks) and only their document ids are
 * sent. Files from earlier in the conversation are carried into the next
 * message — visibly, and removable — so follow-up questions can refer to them.
 */
export function AIChat({
  endpoint,
  buildBody,
  commandEndpoint,
  currentPath,
  actionMode = false,
  onActionModeChange,
  onNavigate,
  onActionExecuted,
  enableVoiceLanguageSwitch = false,
  enableVoiceReplies = false,
  suggestions,
  placeholder,
  emptyTitle,
  emptyDescription,
  unavailableReason,
  className,
  maxHistory = MAX_CHAT_HISTORY_TURNS,
  allowAttachments = false,
  userName,
}: AIChatProps) {
  const firstName = extractUserFirstName(userName);
  const reduced = useReducedMotion();
  const voiceSupported = useSpeechRecognitionSupported();
  const {
    lang: voiceLang,
    rate: voiceRate,
    style: voiceStyle,
    voiceURI,
    autoSendVoice,
    speakReplies,
  } = useVoicePreferences();
  const voiceReply = useVoiceReply(voiceLang, voiceRate, voiceURI, voiceStyle);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [interimVoice, setInterimVoice] = useState("");
  const speakRepliesRef = useRef(speakReplies);
  const pendingCardRef = useRef<PendingCardHandlers | null>(null);
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());
  const controller = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const draftRef = useRef(draft);
  const messagesRef = useRef(messages);
  const scrollRaf = useRef<number | null>(null);
  const autoSendTimer = useRef<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const files = useChatAttachments(MAX_CHAT_ATTACHMENTS);
  const streaming = messages.some((message) => message.status === "streaming");
  const disabled = Boolean(unavailableReason);

  const updateVoiceLang = (next: string) => {
    const resolved: VoiceLang = next === "hi-IN" ? "hi-IN" : "en-IN";
    writeVoicePreferences({ lang: resolved });
  };

  const toggleAutoSendVoice = () => {
    writeVoicePreferences({ autoSendVoice: !autoSendVoice });
  };

  const toggleSpeakReplies = () => {
    const next = !speakReplies;
    if (!next) voiceReply.stop();
    writeVoicePreferences({ speakReplies: next });
  };

  const cycleVoiceRate = () => {
    const idx = VOICE_RATES.findIndex((item) => item.value === voiceRate);
    const next = VOICE_RATES[(idx + 1) % VOICE_RATES.length]!.value;
    writeVoicePreferences({ rate: next });
  };

  const cycleVoiceStyle = () => {
    const idx = VOICE_STYLES.findIndex((item) => item.value === voiceStyle);
    const next: VoiceStyle = VOICE_STYLES[(idx + 1) % VOICE_STYLES.length]!.value;
    writeVoicePreferences({ style: next });
    voiceReply.speak("voice-preview", getVoicePreviewText(voiceLang, next, firstName), voiceLang);
  };

  const previewVoice = () => {
    if (voiceReply.speakingId === "voice-preview") {
      voiceReply.stop();
      return;
    }
    voiceReply.speak(
      "voice-preview",
      getVoicePreviewText(voiceLang, voiceStyle, firstName),
      voiceLang,
    );
  };

  const updateVoiceURI = (nextURI: string) => {
    writeVoicePreferences({ voiceURI: nextURI });
  };

  const registerPendingCard = (handlers: PendingCardHandlers | null) => {
    pendingCardRef.current = handlers;
  };

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    speakRepliesRef.current = speakReplies;
  }, [speakReplies]);

  const ready: SentAttachment[] = files.pending.flatMap((a) =>
    a.state === "ready" && a.documentId
      ? [{ documentId: a.documentId, name: a.name, size: a.size, mimeType: a.mimeType }]
      : [],
  );
  const working = files.pending.some(
    (a) => a.state === "preparing" || a.state === "uploading" || a.state === "saving",
  );
  const failed = files.pending.some((a) => a.state === "failed");

  // Files from earlier messages, newest first, that the next message carries.
  const carried: SentAttachment[] = [];
  if (allowAttachments) {
    const seen = new Set(ready.map((a) => a.documentId));
    for (const message of [...messages].reverse()) {
      for (const attachment of message.attachments ?? []) {
        if (seen.has(attachment.documentId) || dropped.has(attachment.documentId)) continue;
        seen.add(attachment.documentId);
        carried.push(attachment);
      }
    }
    carried.splice(Math.max(0, MAX_CHAT_ATTACHMENTS - ready.length));
  }

  const canSend =
    !streaming && !disabled && !working && !failed && (draft.trim().length > 0 || ready.length > 0);

  useEffect(() => {
    if (scrollRaf.current !== null) window.cancelAnimationFrame(scrollRaf.current);
    scrollRaf.current = window.requestAnimationFrame(() => {
      scrollRaf.current = null;
      bottomRef.current?.scrollIntoView({
        behavior: reduced || streaming ? "auto" : "smooth",
        block: "end",
      });
    });
    return () => {
      if (scrollRaf.current !== null) {
        window.cancelAnimationFrame(scrollRaf.current);
        scrollRaf.current = null;
      }
    };
  }, [messages, reduced, streaming]);

  useEffect(
    () => () => {
      controller.current?.abort();
      if (autoSendTimer.current !== null) {
        window.clearTimeout(autoSendTimer.current);
        autoSendTimer.current = null;
      }
    },
    [],
  );

  const patch = (id: string, next: Partial<ChatMessage>) =>
    setMessages((current) => current.map((m) => (m.id === id ? { ...m, ...next } : m)));

  const send = async (
    text: string,
    prior: ChatMessage[],
    resend?: { attachments: SentAttachment[]; attachmentIds: string[] },
  ) => {
    if (streaming || disabled || sending.current) return;
    const attachments = resend ? resend.attachments : ready;
    const attachmentIds = resend
      ? resend.attachmentIds
      : [...ready, ...carried].map((a) => a.documentId).slice(0, MAX_CHAT_ATTACHMENTS);
    if (!resend && (working || failed)) return;

    const message = text.trim() || (attachments.length ? defaultQuestion(attachments.length) : "");
    if (!message) return;
    sending.current = true;
    voiceReply.stop();

    const history: ChatTurn[] = prior
      .filter((m) => m.status === "done" && m.content.trim())
      .slice(-maxHistory)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 8_000) }));

    const user: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: message,
      status: "done",
      attachments,
      attachmentIds,
    };
    const reply: ChatMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      status: "streaming",
    };
    setMessages([...prior, user, reply]);
    setDraft("");
    if (!resend) files.clear();

    const abort = new AbortController();
    controller.current = abort;
    const useCommand = Boolean(commandEndpoint && actionMode && attachmentIds.length === 0);
    try {
      if (useCommand && commandEndpoint) {
        const { data: plan } = await apiClient.post<CopilotCommandResult>(
          commandEndpoint,
          { message, history, ...(currentPath ? { currentPath } : {}) },
          { signal: abort.signal },
        );
        patch(reply.id, {
          status: "done",
          content: plan.reply,
          commandPlan: plan,
        });
        if (enableVoiceReplies && speakRepliesRef.current) {
          voiceReply.speak(reply.id, plan.reply);
        }
      } else {
        let streamedText = "";
        const done = await streamAI(endpoint, buildBody(message, history, attachmentIds), {
          signal: abort.signal,
          onDelta: (delta) => {
            streamedText += delta;
            setMessages((current) =>
              current.map((m) => (m.id === reply.id ? { ...m, content: m.content + delta } : m)),
            );
          },
        });
        patch(reply.id, { status: "done", truncated: done.truncated });
        if (enableVoiceReplies && speakRepliesRef.current && streamedText.trim()) {
          voiceReply.speak(reply.id, streamedText);
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        patch(reply.id, { status: "stopped" });
      } else {
        patch(reply.id, {
          status: "error",
          error:
            error instanceof ApiError
              ? error.isRateLimited
                ? `You've reached the AI limit for now. Try again${error.retryAfterSeconds ? ` in about ${Math.ceil(error.retryAfterSeconds / 60)} min` : " later"}.`
                : error.message
              : "The AI could not answer. Try again.",
        });
      }
    } finally {
      sending.current = false;
      if (controller.current === abort) controller.current = null;
    }
  };

  const submit = () => {
    if (canSend) void send(draft, messages);
  };

  const retryLast = () => {
    const lastUserIndex = messages.map((m) => m.role).lastIndexOf("user");
    if (lastUserIndex === -1) return;
    const original = messages[lastUserIndex]!;
    void send(original.content, messages.slice(0, lastUserIndex), {
      attachments: original.attachments ?? [],
      attachmentIds: original.attachmentIds ?? [],
    });
  };

  const chooseFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const refused = files.add([...list]);
    if (refused > 0) {
      toast.info(`Attach up to ${MAX_CHAT_ATTACHMENTS} files per message.`);
    }
  };

  const removeAttachment = (key: string) => {
    const removed = files.remove(key);
    if (removed?.state === "ready") {
      toast.info("Removed from this message", {
        description: "The file was already saved to your document vault and stays there.",
      });
    }
  };

  const last = messages[messages.length - 1];
  const statusHint = working
    ? "Your files are being uploaded. You can send once they are ready."
    : failed
      ? "Remove or retry the files that failed before sending."
      : null;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 py-2"
        aria-live="polite"
        aria-busy={streaming}
      >
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col items-center justify-center gap-4 px-2 py-4 text-center">
            <span className="relative flex size-16 items-center justify-center">
              <span
                aria-hidden
                className="absolute inset-0 animate-ai-breathe rounded-3xl bg-gradient-ai opacity-60 blur-xl"
              />
              <span className="relative flex size-14 items-center justify-center rounded-2xl bg-gradient-ai text-white shadow-glow-purple ring-1 ring-white/20">
                <Sparkles className="size-7" aria-hidden />
              </span>
            </span>
            <div className="space-y-1.5">
              <p className="font-heading text-lg font-semibold tracking-tight">{emptyTitle}</p>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">{emptyDescription}</p>
            </div>
            <div className="grid w-full max-w-2xl gap-2 sm:grid-cols-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={disabled || working || failed}
                  onClick={() => void send(suggestion, messagesRef.current)}
                  className="group/suggestion flex items-center gap-2 rounded-xl border border-border bg-surface/60 px-3.5 py-2.5 text-left text-xs transition-[border-color,background-color,transform] duration-200 outline-none hover:-translate-y-px hover:border-brand-purple/45 hover:bg-brand-purple/10 focus-visible:ring-3 focus-visible:ring-brand-purple/35 disabled:pointer-events-none disabled:opacity-50"
                >
                  <Sparkles
                    className="size-3.5 shrink-0 text-brand-purple opacity-70 transition-opacity group-hover/suggestion:opacity-100"
                    aria-hidden
                  />
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message, index) => (
              <div
                key={message.id}
                className={cn(
                  "flex gap-3",
                  !reduced && "animate-fade-up motion-reduce:animate-none",
                  message.role === "user" && "flex-row-reverse",
                )}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-xl",
                    message.role === "user"
                      ? "border border-border bg-muted text-muted-foreground"
                      : "bg-gradient-ai text-white shadow-[0_6px_18px_-8px_var(--brand-purple)]",
                  )}
                  aria-hidden
                >
                  {message.role === "user" ? (
                    <UserRound className="size-4" />
                  ) : (
                    <Sparkles className="size-4" />
                  )}
                </span>
                <div
                  className={cn(
                    "max-w-[88%] min-w-0 rounded-2xl px-4 py-3 sm:max-w-[85%]",
                    message.role === "user"
                      ? "rounded-tr-md bg-primary text-primary-foreground shadow-cta"
                      : "rounded-tl-md border border-brand-purple/20 bg-surface/80 shadow-glass",
                  )}
                >
                  <span className="sr-only">
                    {message.role === "user" ? "You said:" : "Assistant:"}
                  </span>
                  {message.role === "user" && (
                    <SentAttachmentList
                      attachments={message.attachments ?? []}
                      label="Attached files"
                      className="mb-2"
                    />
                  )}
                  {message.role === "user" ? (
                    <p className="text-sm leading-6 whitespace-pre-wrap">{message.content}</p>
                  ) : message.content ? (
                    <MarkdownText text={message.content} />
                  ) : message.status === "streaming" ? (
                    <TypingDots reading={(messages[index - 1]?.attachmentIds?.length ?? 0) > 0} />
                  ) : null}

                  {message.role === "assistant" && message.commandPlan && (
                    <CopilotActionCard
                      plan={message.commandPlan}
                      onNavigate={onNavigate}
                      onExecuted={onActionExecuted}
                      onSelectChip={(chip) => void send(chip, messagesRef.current)}
                      onSpeakText={(id, text) => {
                        voiceReply.speak(id, text);
                      }}
                      isLatestPending={index === messages.length - 1}
                      onRegisterPending={registerPendingCard}
                    />
                  )}

                  {message.role === "assistant" && message.status === "error" && (
                    <p
                      role="alert"
                      className="mt-1 flex items-start gap-2 text-sm text-destructive"
                    >
                      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {message.error}
                    </p>
                  )}
                  {message.role === "assistant" && message.status === "stopped" && (
                    <p className="mt-2 text-xs text-muted-foreground">Stopped.</p>
                  )}
                  {message.role === "assistant" && message.truncated && (
                    <p className="mt-2 text-xs text-warning">
                      The answer reached its length limit and may be incomplete.
                    </p>
                  )}
                  {message.role === "assistant" && message.status === "done" && message.content && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <AiGeneratedLabel />
                      <button
                        type="button"
                        className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:px-1.5 sm:py-0.5 sm:text-[11px]"
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(message.content)
                            .then(() => toast.success("Copied"))
                            .catch(() => toast.error("Could not copy"))
                        }
                      >
                        <Copy className="size-3" aria-hidden /> Copy
                      </button>
                      {enableVoiceReplies && voiceReply.supported && (
                        <button
                          type="button"
                          className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:px-1.5 sm:py-0.5 sm:text-[11px]"
                          onClick={() => {
                            if (voiceReply.speakingId === message.id) {
                              voiceReply.stop();
                            } else {
                              voiceReply.speak(message.id, message.content);
                            }
                          }}
                        >
                          {voiceReply.speakingId === message.id ? (
                            <>
                              <VolumeX className="size-3 text-brand-purple" aria-hidden /> Stop
                              audio
                            </>
                          ) : (
                            <>
                              <Volume2 className="size-3" aria-hidden /> Listen
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {unavailableReason && (
        <p className="mb-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-5">
          {unavailableReason}
        </p>
      )}

      <form
        className="space-y-2 border-t border-border pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {allowAttachments && (files.pending.length > 0 || carried.length > 0) && (
          <div className="space-y-2" aria-live="polite">
            {files.pending.length > 0 && (
              <ul aria-label="Files to send" className="flex flex-wrap gap-2">
                {files.pending.map((attachment) => (
                  <AttachmentChip
                    key={attachment.key}
                    attachment={attachment}
                    onRemove={() => removeAttachment(attachment.key)}
                    onRetry={() => files.retry(attachment.key)}
                  />
                ))}
              </ul>
            )}
            {carried.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>Also included from this conversation:</span>
                <SentAttachmentList
                  attachments={carried}
                  label="Files from this conversation included with your next message"
                  onRemove={(documentId) =>
                    setDropped((current) => new Set(current).add(documentId))
                  }
                />
              </div>
            )}
          </div>
        )}

        {commandEndpoint && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {onActionModeChange && (
                <button
                  type="button"
                  disabled={disabled || streaming}
                  onClick={() => onActionModeChange(!actionMode)}
                  aria-pressed={actionMode}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-6 sm:py-0.5",
                    actionMode
                      ? "border-brand-purple/45 bg-brand-purple/15 text-foreground"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Sparkles className="size-3 text-brand-purple" aria-hidden />
                  Voice &amp; Actions: {actionMode ? "On" : "Off"}
                </button>
              )}
              {voiceSupported && (
                <button
                  type="button"
                  disabled={disabled || streaming}
                  onClick={toggleAutoSendVoice}
                  aria-pressed={autoSendVoice}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-6 sm:py-0.5",
                    autoSendVoice
                      ? "border-primary/45 bg-primary/15 text-foreground"
                      : "border-border bg-muted/40 text-muted-foreground hover:text-foreground",
                  )}
                >
                  Hands-free voice: {autoSendVoice ? "On" : "Off"}
                </button>
              )}
              {enableVoiceReplies && voiceReply.supported && (
                <>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={toggleSpeakReplies}
                    aria-pressed={speakReplies}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-6 sm:py-0.5",
                      speakReplies
                        ? "border-brand-purple/45 bg-brand-purple/15 text-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {speakReplies ? (
                      <Volume2 className="size-3 text-brand-purple" aria-hidden />
                    ) : (
                      <VolumeX className="size-3" aria-hidden />
                    )}
                    Speak replies: {speakReplies ? "On" : "Off"}
                  </button>
                  {speakReplies && (
                    <>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={cycleVoiceStyle}
                        aria-label={`Voice style ${getVoiceStylePreset(voiceStyle).label}`}
                        title="Switch voice style (Cute, Warm, Natural, Calm)"
                        className="inline-flex min-h-8 items-center rounded-full border border-brand-purple/35 bg-brand-purple/10 px-2.5 py-1 text-xs font-medium text-foreground transition-colors outline-none hover:bg-brand-purple/20 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-6 sm:px-2 sm:py-0.5 sm:text-[10px]"
                      >
                        {getVoiceStylePreset(voiceStyle).label}
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={cycleVoiceRate}
                        aria-label={`Speech speed ${voiceRate}x`}
                        title="Change speech speed"
                        className="inline-flex min-h-8 items-center rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-6 sm:px-2 sm:py-0.5 sm:text-[10px]"
                      >
                        {voiceRate}x
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={previewVoice}
                        aria-label="Preview voice"
                        title="Test how this voice sounds"
                        className="inline-flex min-h-8 items-center rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:min-h-6 sm:px-2 sm:py-0.5 sm:text-[10px]"
                      >
                        {voiceReply.speakingId === "voice-preview" ? "Stop" : "Test"}
                      </button>
                      {voiceReply.voices.length > 0 && (
                        <select
                          aria-label="Voice reply voice"
                          value={voiceURI}
                          onChange={(e) => updateVoiceURI(e.target.value)}
                          className="h-9 max-w-full rounded-full border border-border bg-background px-2.5 text-base text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:max-w-44 md:h-6 md:max-w-36 md:text-[10px]"
                        >
                          <option value="">Auto best ({voiceLang})</option>
                          {voiceReply.voices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
            {interimVoice && (
              <span aria-live="polite" className="truncate text-brand-purple">
                Listening: &ldquo;{interimVoice}&rdquo;
              </span>
            )}
          </div>
        )}

        <div className="relative">
          {allowAttachments && (
            <>
              <input
                ref={fileInput}
                type="file"
                multiple
                accept={AI_ATTACHMENT_ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(event) => {
                  chooseFiles(event.target.files);
                  event.target.value = "";
                }}
              />
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                className="absolute bottom-2 left-2"
                aria-label="Attach files"
                title={`Attach ${AI_ATTACHMENT_TYPES_LABEL}`}
                disabled={disabled || streaming || files.pending.length >= MAX_CHAT_ATTACHMENTS}
                onClick={() => fileInput.current?.click()}
              >
                <Paperclip />
              </Button>
            </>
          )}
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder={placeholder}
            aria-label="Message"
            rows={2}
            maxLength={4000}
            disabled={disabled}
            className={cn(
              "min-h-[3.25rem] resize-none",
              enableVoiceLanguageSwitch ? "pr-30" : "pr-22",
              allowAttachments && "pl-12",
            )}
          />
          <VoiceInputButton
            disabled={disabled || streaming}
            lang={voiceLang}
            onLanguageChange={updateVoiceLang}
            allowLanguageSwitch={enableVoiceLanguageSwitch}
            className="absolute right-11 bottom-2"
            onInterim={setInterimVoice}
            onRecordingStart={() => {
              voiceReply.stop();
              if (commandEndpoint && onActionModeChange && !actionMode && ready.length === 0) {
                onActionModeChange(true);
              }
            }}
            onTranscript={(spoken) => {
              const next = draftRef.current.trim()
                ? `${draftRef.current.trim()} ${spoken}`
                : spoken;
              draftRef.current = next;
              setDraft(next);
            }}
            onRecordingEnd={(hadSpeech) => {
              if (!autoSendVoice || !hadSpeech) return;
              if (autoSendTimer.current !== null) window.clearTimeout(autoSendTimer.current);
              autoSendTimer.current = window.setTimeout(() => {
                autoSendTimer.current = null;
                const spokenDraft = draftRef.current.trim();
                if (!spokenDraft || sending.current) return;
                const pending = pendingCardRef.current;
                const decision = pending ? parseVoiceConfirmation(spokenDraft) : null;
                if (decision === "confirm") {
                  draftRef.current = "";
                  setDraft("");
                  if (!pending?.allowVoiceConfirm) {
                    toast.error(
                      "Hands-free voice confirmation is disabled for sensitive actions. Click Confirm directly and complete verification.",
                    );
                    return;
                  }
                  pending.confirm();
                  return;
                }
                if (decision === "cancel") {
                  draftRef.current = "";
                  setDraft("");
                  pendingCardRef.current?.cancel();
                  return;
                }
                void send(spokenDraft, messagesRef.current);
              }, 80);
            }}
          />
          {streaming ? (
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              className="absolute right-2 bottom-2"
              aria-label="Stop generating"
              onClick={() => controller.current?.abort()}
            >
              <Square className="size-3.5 fill-current" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon-sm"
              className="absolute right-2 bottom-2"
              aria-label="Send"
              disabled={!canSend}
            >
              <ArrowUp />
            </Button>
          )}
        </div>
        {statusHint && (
          <p role="status" className="text-[11px] text-muted-foreground">
            {statusHint}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>
            Enter to send · Shift+Enter for a new line · not stored after you leave
            {allowAttachments && (
              <span className="block">
                Attach {AI_ATTACHMENT_TYPES_LABEL} · up to {formatBytes(MAX_DOCUMENT_BYTES)} · files
                are saved to your private document vault
              </span>
            )}
          </span>
          <span className="flex items-center gap-1">
            {last && (last.status === "error" || last.status === "stopped") && (
              <Button type="button" size="xs" variant="ghost" onClick={retryLast}>
                <RotateCcw data-icon="inline-start" /> Retry
              </Button>
            )}
            {messages.length > 0 && (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={streaming}
                onClick={() => {
                  voiceReply.stop();
                  setMessages([]);
                  setDropped(new Set());
                }}
              >
                <Trash2 data-icon="inline-start" /> Clear
              </Button>
            )}
          </span>
        </div>
      </form>
    </div>
  );
}
