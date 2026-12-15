"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Browser-native Text-to-Speech (TTS) helpers for Copilot voice replies.
 *
 * Uses `window.speechSynthesis` so zero external audio APIs or credentials
 * are required and degrades gracefully where unavailable.
 */
export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function useSpeechSynthesisSupported(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => isSpeechSynthesisSupported(),
    () => false,
  );
}

/** Strips Markdown syntax and URLs so spoken replies sound natural. */
export function stripMarkdownForSpeech(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[*_~>]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1_200);
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function pickSpeechLang(text: string, preferredLang = "en-IN"): string {
  if (DEVANAGARI_RE.test(text)) return "hi-IN";
  return preferredLang;
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore cleanup errors when speechSynthesis is idle or torn down.
  }
}

export function useVoiceReply(preferredLang = "en-IN") {
  const supported = useSpeechSynthesisSupported();
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);

  const stop = useCallback(() => {
    activeIdRef.current = null;
    setSpeakingId(null);
    stopSpeaking();
  }, []);

  const speak = useCallback(
    (id: string, rawText: string, langOverride?: string) => {
      if (!supported) return false;
      const cleaned = stripMarkdownForSpeech(rawText);
      if (!cleaned) return false;

      stopSpeaking();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = langOverride ?? pickSpeechLang(cleaned, preferredLang);
      utterance.rate = 1.02;

      activeIdRef.current = id;
      setSpeakingId(id);

      const finish = () => {
        if (activeIdRef.current === id) {
          activeIdRef.current = null;
          setSpeakingId(null);
        }
      };
      utterance.onend = finish;
      utterance.onerror = finish;

      try {
        window.speechSynthesis.speak(utterance);
        return true;
      } catch {
        finish();
        return false;
      }
    },
    [preferredLang, supported],
  );

  useEffect(() => () => stop(), [stop]);

  return { supported, speakingId, speak, stop };
}
