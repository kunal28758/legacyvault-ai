import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GlobalVoiceCopilot, suggestionsForPath } from "@/components/ai/global-voice-copilot";
import {
  extractUserFirstName,
  getVoicePreviewText,
  getVoiceStylePreset,
  parseVoiceConfirmation,
  pickBestVoice,
  pickSpeechLang,
  prosodyForChunk,
  rankVoices,
  readVoicePreferences,
  splitIntoSpeechChunks,
  stripMarkdownForSpeech,
  writeVoicePreferences,
} from "@/lib/client/speech";

const nav = vi.hoisted(() => ({
  pathname: "/dashboard",
  push: vi.fn(),
}));

vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({ __internal_openReverification: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));

function renderGlobal() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <GlobalVoiceCopilot />
    </QueryClientProvider>,
  );
}

describe("speech helpers", () => {
  it("strips markdown links/formatting, detects Devanagari, picks Indian voices, and persists prefs", () => {
    window.localStorage.clear();
    expect(
      stripMarkdownForSpeech("**Done!** [Open Will Studio](/ai/will-generator)\n- Step 1"),
    ).toBe("Done! Open Will Studio. Step 1");
    expect(pickSpeechLang("आपका ड्राफ्ट तैयार है", "en-IN")).toBe("hi-IN");
    expect(pickSpeechLang("Your draft is ready", "en-IN")).toBe("en-IN");

    expect(parseVoiceConfirmation("Confirm")).toBe("confirm");
    expect(parseVoiceConfirmation("Haan, save kar do!")).toBe("confirm");
    expect(parseVoiceConfirmation("Mat karo")).toBe("cancel");
    expect(parseVoiceConfirmation("Yes add my spouse Rahul to HDFC Savings")).toBeNull();

    const voices = [
      { name: "Generic US", lang: "en-US", voiceURI: "us-1", localService: true },
      { name: "Google हिन्दी", lang: "hi-IN", voiceURI: "hi-google", localService: false },
      { name: "Microsoft Neerja", lang: "en-IN", voiceURI: "en-in-ms", localService: true },
    ];
    expect(pickBestVoice(voices, "hi-IN")?.voiceURI).toBe("hi-google");
    expect(pickBestVoice(voices, "en-IN")?.voiceURI).toBe("en-in-ms");

    writeVoicePreferences({ lang: "hi-IN", speakReplies: true, rate: 1.2, autoSendVoice: true });
    expect(readVoicePreferences()).toMatchObject({
      lang: "hi-IN",
      speakReplies: true,
      rate: 1.2,
      autoSendVoice: true,
    });

    expect(suggestionsForPath("/documents")[0]).toMatch(/document/i);
    expect(suggestionsForPath("/assets/financial")[0]).toMatch(/asset/i);
    expect(suggestionsForPath("/legacy-plan")[0]).toMatch(/will/i);
    expect(suggestionsForPath("/settings")[0]).toMatch(/export/i);
    expect(suggestionsForPath("/video-legacy")[0]).toMatch(/video/i);

    // Strips emojis and cleans symbols for natural speech
    expect(stripMarkdownForSpeech("Done! ✨ 100% protected → 2FA on")).toBe(
      "Done! 100 percent protected, two factor authentication on",
    );

    // Ranks Neural / Online (Natural) sweet voices above legacy robotic local voices
    const ranked = rankVoices(
      [
        { name: "Microsoft Ravi Desktop", lang: "en-IN", voiceURI: "ravi", localService: true },
        {
          name: "Microsoft Neerja Online (Natural)",
          lang: "en-IN",
          voiceURI: "neerja-neural",
          localService: false,
        },
        { name: "Microsoft Heera", lang: "en-IN", voiceURI: "heera", localService: true },
      ],
      "en-IN",
    );
    expect(ranked[0]?.voiceURI).toBe("neerja-neural");

    // Splits long text cleanly into sentence chunks
    const chunks = splitIntoSpeechChunks(
      "First sentence is clear and friendly. Second sentence gives helpful context. Third sentence closes politely with a warm smile. Fourth sentence keeps the total length above one hundred and eighty characters easily.",
    );
    expect(chunks.length).toBeGreaterThan(1);

    // Default Cute voice preset is sweet and lively
    expect(getVoiceStylePreset("cute").pitch).toBeGreaterThan(1.1);
    writeVoicePreferences({ style: "warm" });
    expect(readVoicePreferences().style).toBe("warm");

    // Extracts clean first names and never uses email addresses
    expect(extractUserFirstName("Kunal Yaduvanshi")).toBe("Kunal");
    expect(extractUserFirstName("kunal@example.com")).toBeNull();
    expect(extractUserFirstName("  प्रिया शर्मा  ")).toBe("प्रिया");

    // Personalizes voice previews in English and Hindi with the user's name
    expect(getVoicePreviewText("en-IN", "cute", "Kunal Yaduvanshi")).toContain("Hey Kunal!");
    expect(getVoicePreviewText("hi-IN", "cute", "Kunal Yaduvanshi")).toContain("नमस्ते Kunal!");
    expect(getVoicePreviewText("en-IN", "warm", "bad@email.com")).not.toContain("@");

    // Humanizes currency, abbreviations, routes, and em-dashes
    expect(stripMarkdownForSpeech("Saved ₹50000 — e.g. MFA & OTP on /legacy-plan")).toBe(
      "Saved rupees 50000, for example multi-factor authentication and one time code on legacy plan",
    );

    // Subtle prosody contour lifts questions and gives breathing pauses
    const preset = getVoiceStylePreset("cute");
    const questionProsody = prosodyForChunk("Should I save this?", 1, preset);
    const statementProsody = prosodyForChunk("Your vault is ready.", 1, preset);
    expect(questionProsody.pitch).toBeGreaterThan(statementProsody.pitch);
    expect(questionProsody.pauseMs).toBeGreaterThanOrEqual(statementProsody.pauseMs);

    window.localStorage.clear();
  });
});

describe("GlobalVoiceCopilot", () => {
  beforeEach(() => {
    nav.pathname = "/dashboard";
    nav.push.mockReset();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("hides itself on /ai so only the full Copilot is shown", () => {
    nav.pathname = "/ai";
    renderGlobal();
    expect(screen.queryByRole("button", { name: /Open Voice Copilot/i })).not.toBeInTheDocument();
  });

  it("opens via Ctrl+. or click, speaks command replies when Listen is clicked, and closes on Escape", async () => {
    const speakSpy = vi.fn();
    const cancelSpy = vi.fn();
    class MockUtterance {
      text: string;
      lang = "";
      rate = 1;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal("SpeechSynthesisUtterance", MockUtterance);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { speak: speakSpy, cancel: cancelSpy },
    });

    const fetchSpy = vi.fn(async (url: string) => {
      if (url.endsWith("/users/me")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: "u1", name: "Kunal Yaduvanshi", email: "kunal@example.com" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/ai/status")) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { configured: true, provider: "gemini", fallback: null, fallbacks: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            kind: "navigate",
            reply: "Opening AI Will Studio for you.",
            actionSummary: "",
            navigateRoute: "/ai/will-generator",
            navigateLabel: "Open AI Will Studio",
            willDraft: null,
            beneficiary: null,
            asset: null,
            missingFields: [],
            quickChips: [],
            provider: "gemini",
            model: "gemini-2.5-flash",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    renderGlobal();
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: ".", ctrlKey: true });
    expect(await screen.findByRole("dialog", { name: "Global Voice Copilot" })).toBeInTheDocument();
    expect(await screen.findByText("Hey Kunal, speak or type a command")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "Open Will Studio" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/ }));

    await screen.findByText("Opening AI Will Studio for you.");

    fireEvent.click(screen.getByRole("button", { name: /Listen/i }));
    await waitFor(() => expect(speakSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Open AI Will Studio" }));
    expect(nav.push).toHaveBeenCalledWith("/ai/will-generator");
    expect(screen.queryByRole("dialog", { name: "Global Voice Copilot" })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: ".", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Global Voice Copilot" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Global Voice Copilot" })).not.toBeInTheDocument();
  });
});
