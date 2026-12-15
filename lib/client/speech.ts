"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export type VoiceLang = "en-IN" | "hi-IN";
export type VoiceRate = 0.9 | 1 | 1.2;

export interface VoicePreferences {
  lang: VoiceLang;
  autoSendVoice: boolean;
  speakReplies: boolean;
  rate: VoiceRate;
  voiceURI: string;
}

export const VOICE_RATES: readonly { value: VoiceRate; label: string }[] = [
  { value: 0.9, label: "0.9x" },
  { value: 1, label: "1x" },
  { value: 1.2, label: "1.2x" },
] as const;

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  lang: "en-IN",
  autoSendVoice: false,
  speakReplies: false,
  rate: 1,
  voiceURI: "",
};

const VOICE_PREFS_STORAGE_KEY = "lv.voice.prefs.v1";

let cachedPrefsRaw: string | null | undefined;
let cachedPrefsObj: VoicePreferences = DEFAULT_VOICE_PREFERENCES;
const prefListeners = new Set<() => void>();

/** Reads persisted UI-only voice settings safely (never throws in SSR or blocked storage). */
export function readVoicePreferences(): VoicePreferences {
  if (typeof window === "undefined") return DEFAULT_VOICE_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(VOICE_PREFS_STORAGE_KEY);
    if (raw === cachedPrefsRaw) return cachedPrefsObj;
    cachedPrefsRaw = raw;
    if (!raw) {
      cachedPrefsObj = DEFAULT_VOICE_PREFERENCES;
      return cachedPrefsObj;
    }
    const parsed = JSON.parse(raw) as Partial<VoicePreferences> | null;
    if (!parsed || typeof parsed !== "object") {
      cachedPrefsObj = DEFAULT_VOICE_PREFERENCES;
      return cachedPrefsObj;
    }
    const lang: VoiceLang = parsed.lang === "hi-IN" ? "hi-IN" : "en-IN";
    const rate: VoiceRate =
      parsed.rate === 0.9 || parsed.rate === 1.2 || parsed.rate === 1 ? parsed.rate : 1;
    cachedPrefsObj = {
      lang,
      autoSendVoice: Boolean(parsed.autoSendVoice),
      speakReplies: Boolean(parsed.speakReplies),
      rate,
      voiceURI: typeof parsed.voiceURI === "string" ? parsed.voiceURI.slice(0, 160) : "",
    };
    return cachedPrefsObj;
  } catch {
    return DEFAULT_VOICE_PREFERENCES;
  }
}

export function writeVoicePreferences(next: Partial<VoicePreferences>): VoicePreferences {
  const merged: VoicePreferences = { ...readVoicePreferences(), ...next };
  const serialized = JSON.stringify(merged);
  cachedPrefsRaw = serialized;
  cachedPrefsObj = merged;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(VOICE_PREFS_STORAGE_KEY, serialized);
    } catch {
      // Ignore quota / private-browsing storage denials.
    }
  }
  prefListeners.forEach((listener) => listener());
  return merged;
}

function subscribeVoicePrefs(listener: () => void): () => void {
  prefListeners.add(listener);
  if (typeof window === "undefined") return () => prefListeners.delete(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === VOICE_PREFS_STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    prefListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useVoicePreferences(): VoicePreferences {
  return useSyncExternalStore(
    subscribeVoicePrefs,
    readVoicePreferences,
    () => DEFAULT_VOICE_PREFERENCES,
  );
}

const CONFIRM_PHRASES = new Set([
  "confirm",
  "yes",
  "yes confirm",
  "confirm it",
  "save",
  "save it",
  "yes save",
  "yes save it",
  "ok confirm",
  "ok save",
  "proceed",
  "haan",
  "haan confirm",
  "haan save kar do",
  "haan kar do",
  "save kar do",
  "kar do",
  "thik hai",
  "theek hai",
]);

const CANCEL_PHRASES = new Set([
  "cancel",
  "no",
  "cancel it",
  "stop",
  "dismiss",
  "mat karo",
  "nahi",
  "band karo",
  "ruko",
]);

/**
 * Matches only short, unambiguous voice confirmation/cancellation commands so
 * longer edits ("Yes, change email to ...") still go to the AI planner.
 */
export function parseVoiceConfirmation(raw: string): "confirm" | "cancel" | null {
  const normalized = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return null;
  if (CONFIRM_PHRASES.has(normalized)) return "confirm";
  if (CANCEL_PHRASES.has(normalized)) return "cancel";
  return null;
}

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

/** Redacts secrets/OTPs/tokens before passing AI text to speech synthesis. */
export function sanitizeTextForSpeech(input: string): string {
  return input
    .replace(/otpauth:\/\/[^\s)"']+/gi, "redacted authenticator link")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "redacted token")
    .replace(/\b(?:sk_live|sk_test|pk_live|pk_test|whsec|re)_[A-Za-z0-9_-]{8,}\b/g, "redacted key")
    .replace(
      /\b((?:otp|one[- ]time code|verification code|backup code|recovery code|totp secret)\b[\s:=]*(?:is\b[\s:=]*)?)[A-Za-z0-9-]{4,32}\b/gi,
      "$1redacted",
    );
}

/** Strips Markdown syntax and URLs so spoken replies sound natural. */
export function stripMarkdownForSpeech(input: string): string {
  return sanitizeTextForSpeech(input)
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

function voiceQualityScore(
  voice: Pick<SpeechSynthesisVoice, "name" | "localService" | "lang">,
  targetLang: string,
): number {
  const vLang = voice.lang.toLowerCase();
  const target = targetLang.toLowerCase();
  let score = 0;
  if (vLang === target) score += 100;
  else if (vLang.startsWith(target.split("-")[0] ?? target)) score += 40;
  if (/natural|google|microsoft|rishi|veena|heera|swara|lekha|neerja/i.test(voice.name)) {
    score += 20;
  }
  if (voice.localService) score += 5;
  return score;
}

/** Picks the clearest matching Indian/regional voice from `speechSynthesis.getVoices()`. */
export function pickBestVoice<
  T extends Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI" | "localService">,
>(voices: readonly T[], targetLang: string, preferredVoiceURI?: string): T | null {
  if (voices.length === 0) return null;
  if (preferredVoiceURI) {
    const pinned = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (pinned) return pinned;
  }
  const ranked = voices
    .map((voice) => ({ voice, score: voiceQualityScore(voice, targetLang) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.voice ?? null;
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore cleanup errors when speechSynthesis is idle or torn down.
  }
}

export function useVoiceReply(
  preferredLang: string = "en-IN",
  rate: VoiceRate = 1,
  preferredVoiceURI: string = "",
) {
  const supported = useSpeechSynthesisSupported();
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const activeIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices?.() ?? [];
        setVoices(
          list.filter((v) => /^(en|hi)(-|$)/i.test(v.lang) || /india/i.test(v.name)).slice(0, 20),
        );
      } catch {
        setVoices([]);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
    };
  }, [supported]);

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
      const targetLang = langOverride ?? pickSpeechLang(cleaned, preferredLang);
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = targetLang;
      utterance.rate = rate;
      const chosenVoice = pickBestVoice(voices, targetLang, preferredVoiceURI);
      if (chosenVoice) utterance.voice = chosenVoice;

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
    [preferredLang, preferredVoiceURI, rate, supported, voices],
  );

  useEffect(() => () => stop(), [stop]);

  return { supported, voices, speakingId, speak, stop };
}
