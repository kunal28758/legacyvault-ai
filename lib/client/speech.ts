"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export type VoiceLang = "en-IN" | "hi-IN";
export type VoiceRate = 0.9 | 1 | 1.2;
export type VoiceStyle = "cute" | "warm" | "natural" | "calm";

export interface VoiceStylePreset {
  value: VoiceStyle;
  label: string;
  pitch: number;
  rateMultiplier: number;
}

export const VOICE_STYLES: readonly VoiceStylePreset[] = [
  { value: "cute", label: "Cute", pitch: 1.15, rateMultiplier: 0.99 },
  { value: "warm", label: "Warm", pitch: 1.06, rateMultiplier: 0.95 },
  { value: "natural", label: "Natural", pitch: 1, rateMultiplier: 1 },
  { value: "calm", label: "Calm", pitch: 0.94, rateMultiplier: 0.91 },
] as const;

export function getVoiceStylePreset(style: VoiceStyle): VoiceStylePreset {
  return VOICE_STYLES.find((item) => item.value === style) ?? VOICE_STYLES[0]!;
}

export interface VoicePreferences {
  lang: VoiceLang;
  autoSendVoice: boolean;
  speakReplies: boolean;
  rate: VoiceRate;
  style: VoiceStyle;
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
  style: "cute",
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
    const style: VoiceStyle =
      parsed.style === "warm" ||
      parsed.style === "natural" ||
      parsed.style === "calm" ||
      parsed.style === "cute"
        ? parsed.style
        : "cute";
    cachedPrefsObj = {
      lang,
      autoSendVoice: Boolean(parsed.autoSendVoice),
      speakReplies: Boolean(parsed.speakReplies),
      rate,
      style,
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

/** Strips Markdown, emojis, and raw symbols so spoken replies sound sweet & natural. */
export function stripMarkdownForSpeech(input: string): string {
  return sanitizeTextForSpeech(input)
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+•]\s+/gm, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s*→\s*/g, ", ")
    .replace(/\s*&\s*/g, " and ")
    .replace(/(\d)%/g, "$1 percent")
    .replace(/\b2FA\b/g, "two factor authentication")
    .replace(/\bDMS\b/g, "Dead Man's Switch")
    .replace(/[*_~>|]+/g, " ")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1_200);
}

/** Splits longer replies into natural sentence chunks (prevents Chrome 15s cutoff). */
export function splitIntoSpeechChunks(text: string, maxLen = 180): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const parts = cleaned.match(/[^.!?।]+[.!?।]*\s*/g) ?? [cleaned];
  const chunks: string[] = [];
  let current = "";
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if ((current + " " + trimmed).trim().length <= maxLen) {
      current = (current + " " + trimmed).trim();
    } else {
      if (current) chunks.push(current);
      if (trimmed.length <= maxLen) {
        current = trimmed;
      } else {
        chunks.push(trimmed.slice(0, maxLen));
        current = trimmed.slice(maxLen).trim();
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function getVoicePreviewText(lang: VoiceLang, style: VoiceStyle): string {
  if (lang === "hi-IN") {
    return style === "cute"
      ? "नमस्ते! मैं आपकी लेगेसी वॉल्ट असिस्टेंट हूँ। आज आपकी क्या मदद करूँ?"
      : "नमस्ते, मैं आपकी लेगेसी वॉल्ट असिस्टेंट हूँ। मैं आपकी मदद के लिए तैयार हूँ।";
  }
  return style === "cute"
    ? "Hi! I'm your LegacyVault assistant. How can I help you today?"
    : "Hello, I'm your LegacyVault assistant. Ready whenever you are.";
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function pickSpeechLang(text: string, preferredLang = "en-IN"): string {
  if (DEVANAGARI_RE.test(text)) return "hi-IN";
  return preferredLang;
}

const NEURAL_RE = /online\s*\(natural\)|natural|neural|multilingual|wavenet|enhanced|premium/i;
const SWEET_VOICE_RE =
  /\b(neerja|swara|ananya|kavya|veena|lekha|aria|jenny|emma|ava|sonia|libby|zira|samantha|karen|moira|tessa|natasha|clara|female|maya|kajal|aditi|heera)\b|google uk english female|google हिन्दी/i;
const HARSH_VOICE_RE = /\b(david|mark|ravi|prabhat|rishi|hemant|espeak|festival|compact)\b/i;

export function voiceQualityScore(
  voice: Pick<SpeechSynthesisVoice, "name" | "localService" | "lang">,
  targetLang: string,
): number {
  const vLang = voice.lang.toLowerCase();
  const target = targetLang.toLowerCase();
  const targetBase = target.split("-")[0] ?? target;
  let score = 0;

  if (vLang === target) score += 100;
  else if (vLang.startsWith(targetBase)) score += 45;
  else return -1;

  if (NEURAL_RE.test(voice.name)) score += 90;
  else if (/google/i.test(voice.name)) score += 50;

  if (SWEET_VOICE_RE.test(voice.name)) score += 35;
  if (HARSH_VOICE_RE.test(voice.name)) score -= 25;
  return score;
}

/** Sorts voices with the sweetest, most natural neural voices first. */
export function rankVoices<
  T extends Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI" | "localService">,
>(voices: readonly T[], targetLang: string): T[] {
  return [...voices].sort(
    (a, b) => voiceQualityScore(b, targetLang) - voiceQualityScore(a, targetLang),
  );
}

/** Picks the sweetest, most natural matching voice from `speechSynthesis.getVoices()`. */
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
  style: VoiceStyle = "cute",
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
        const filtered = list.filter((v) => /^(en|hi)(-|$)/i.test(v.lang) || /india/i.test(v.name));
        setVoices(rankVoices(filtered, preferredLang).slice(0, 24));
      } catch {
        setVoices([]);
      }
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
    };
  }, [preferredLang, supported]);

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
      const preset = getVoiceStylePreset(style);
      const chosenVoice = pickBestVoice(voices, targetLang, preferredVoiceURI);
      const chunks = splitIntoSpeechChunks(cleaned);
      if (chunks.length === 0) return false;

      activeIdRef.current = id;
      setSpeakingId(id);

      const finish = () => {
        if (activeIdRef.current === id) {
          activeIdRef.current = null;
          setSpeakingId(null);
        }
      };

      const speakChunk = (index: number) => {
        if (activeIdRef.current !== id) return;
        const text = chunks[index];
        if (!text) {
          finish();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = targetLang;
        utterance.rate = Math.min(1.5, Math.max(0.75, +(rate * preset.rateMultiplier).toFixed(2)));
        utterance.pitch = preset.pitch;
        utterance.volume = 1;
        if (chosenVoice) utterance.voice = chosenVoice;

        utterance.onend = () => {
          if (index + 1 < chunks.length) speakChunk(index + 1);
          else finish();
        };
        utterance.onerror = finish;

        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          finish();
        }
      };

      speakChunk(0);
      return true;
    },
    [preferredLang, preferredVoiceURI, rate, style, supported, voices],
  );

  useEffect(() => () => stop(), [stop]);

  return { supported, voices, speakingId, speak, stop };
}
