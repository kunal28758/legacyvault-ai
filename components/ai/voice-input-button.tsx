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

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  lang?: string;
  className?: string;
  label?: string;
}

/**
 * Browser-native voice dictation button using Web Speech API (FR-L010).
 *
 * Uses zero third-party audio APIs; hides/disables gracefully if the browser
 * does not expose SpeechRecognition.
 */
export function VoiceInputButton({
  onTranscript,
  disabled,
  lang = "en-IN",
  className,
  label = "Dictate with voice",
}: VoiceInputButtonProps) {
  const supported = useSyncExternalStore(
    () => () => {},
    () => getSpeechRecognitionCtor() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors on already-stopped recognizers.
      }
      recognitionRef.current = null;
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

  const toggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = lang;

    recognition.onresult = (event) => {
      const finals: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result?.isFinal && result[0]?.transcript) {
          finals.push(result[0].transcript.trim());
        }
      }
      const joined = finals.filter(Boolean).join(" ").trim();
      if (joined) onTranscriptRef.current(joined);
    };

    recognition.onerror = (event) => {
      setListening(false);
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        toast.error("Microphone permission is blocked. Allow microphone access and try again.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        toast.error("Voice dictation stopped unexpectedly.");
      }
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      toast.error("Could not start voice dictation.");
    }
  };

  return (
    <Button
      type="button"
      variant={listening ? "destructive" : "ghost"}
      size="icon"
      disabled={disabled}
      onClick={toggle}
      className={cn("size-8 rounded-full", listening && "animate-pulse", className)}
      aria-label={listening ? "Stop voice dictation" : label}
      aria-pressed={listening}
      title={listening ? "Stop voice dictation" : label}
    >
      {listening ? (
        <MicOff className="size-4" aria-hidden />
      ) : (
        <Mic className="size-4" aria-hidden />
      )}
    </Button>
  );
}
