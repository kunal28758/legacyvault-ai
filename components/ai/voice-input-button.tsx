"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, MicOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export const VOICE_LANGUAGES = [
  { code: "en-IN", short: "EN", label: "English (India)" },
  { code: "hi-IN", short: "HI", label: "Hindi (India)" },
] as const;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function useSpeechRecognitionSupported(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => getSpeechRecognitionCtor() !== null,
    () => false,
  );
}

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  onInterim?: (text: string) => void;
  onRecordingStart?: () => void;
  onRecordingEnd?: (hadSpeech: boolean) => void;
  disabled?: boolean;
  lang?: string;
  allowLanguageSwitch?: boolean;
  onLanguageChange?: (lang: string) => void;
  className?: string;
  label?: string;
}

/**
 * Browser-native voice dictation button using Web Speech API (FR-L010).
 *
 * Uses zero third-party audio APIs; hides/disables gracefully if the browser
 * does not expose SpeechRecognition. Optionally exposes an `EN` / `HI`
 * language switcher and interim speech feedback for voice-command workflows.
 */
export function VoiceInputButton({
  onTranscript,
  onInterim,
  onRecordingStart,
  onRecordingEnd,
  disabled,
  lang = "en-IN",
  allowLanguageSwitch = false,
  onLanguageChange,
  className,
  label = "Dictate with voice",
}: VoiceInputButtonProps) {
  const supported = useSpeechRecognitionSupported();
  const [listening, setListening] = useState(false);
  const [selectedLang, setSelectedLang] = useState(lang);
  const effectiveLang = onLanguageChange ? lang : selectedLang;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const hadSpeechRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  const onInterimRef = useRef(onInterim);
  const onRecordingStartRef = useRef(onRecordingStart);
  const onRecordingEndRef = useRef(onRecordingEnd);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
    onInterimRef.current = onInterim;
    onRecordingStartRef.current = onRecordingStart;
    onRecordingEndRef.current = onRecordingEnd;
  }, [onTranscript, onInterim, onRecordingStart, onRecordingEnd]);

  useEffect(() => {
    return () => {
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (!recognition) return;
      // Detach handlers before stopping so unmounting mid-dictation never fires auto-send.
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        // Ignore cleanup errors on already-stopped recognizers.
      }
    };
  }, []);

  if (!supported) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled
        className={cn("size-8 rounded-full opacity-50", className)}
        aria-label="Voice input is not supported in this browser"
        title="Voice dictation requires Chrome, Edge, or Safari with SpeechRecognition"
      >
        <MicOff className="size-4" aria-hidden />
      </Button>
    );
  }

  const cycleLanguage = () => {
    const idx = VOICE_LANGUAGES.findIndex((item) => item.code === effectiveLang);
    const next = VOICE_LANGUAGES[(idx + 1) % VOICE_LANGUAGES.length]!.code;
    setSelectedLang(next);
    onLanguageChange?.(next);
  };

  const toggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      onInterimRef.current?.("");
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = Boolean(onInterimRef.current);
    recognition.lang = effectiveLang;
    hadSpeechRef.current = false;

    recognition.onresult = (event) => {
      const finals: string[] = [];
      const interims: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript?.trim();
        if (!text) continue;
        if (result.isFinal) {
          finals.push(text);
        } else {
          interims.push(text);
        }
      }
      onInterimRef.current?.(interims.join(" ").trim());
      const joined = finals.filter(Boolean).join(" ").trim();
      if (joined) {
        hadSpeechRef.current = true;
        onTranscriptRef.current(joined);
      }
    };

    recognition.onerror = (event) => {
      setListening(false);
      onInterimRef.current?.("");
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        toast.error("Microphone permission is blocked. Allow microphone access and try again.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        toast.error("Voice dictation stopped unexpectedly.");
      }
    };

    recognition.onend = () => {
      setListening(false);
      onInterimRef.current?.("");
      recognitionRef.current = null;
      const hadSpeech = hadSpeechRef.current;
      hadSpeechRef.current = false;
      onRecordingEndRef.current?.(hadSpeech);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
      onRecordingStartRef.current?.();
    } catch {
      setListening(false);
      toast.error("Could not start voice dictation.");
    }
  };

  const activeMeta =
    VOICE_LANGUAGES.find((item) => item.code === effectiveLang) ?? VOICE_LANGUAGES[0];

  const micButton = (
    <Button
      type="button"
      variant={listening ? "destructive" : "ghost"}
      size="icon"
      disabled={disabled}
      onClick={toggle}
      className={cn(
        "size-8 rounded-full",
        listening && "animate-pulse",
        !allowLanguageSwitch && className,
      )}
      aria-label={listening ? "Stop voice dictation" : label}
      aria-pressed={listening}
      title={listening ? "Stop voice dictation" : `${label} (${activeMeta.label})`}
    >
      {listening ? (
        <MicOff className="size-4" aria-hidden />
      ) : (
        <Mic className="size-4" aria-hidden />
      )}
    </Button>
  );

  if (!allowLanguageSwitch) return micButton;

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <button
        type="button"
        disabled={disabled || listening}
        onClick={cycleLanguage}
        aria-label={`Voice language: ${activeMeta.label}. Switch language`}
        title={`Voice recognition language: ${activeMeta.label} (click to switch)`}
        className="rounded-md border border-border bg-background/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors outline-none hover:border-primary/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        {activeMeta.short}
      </button>
      {micButton}
    </span>
  );
}
