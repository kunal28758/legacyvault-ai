import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GlobalVoiceCopilot } from "@/components/ai/global-voice-copilot";
import { pickSpeechLang, stripMarkdownForSpeech } from "@/lib/client/speech";

const nav = vi.hoisted(() => ({
  pathname: "/dashboard",
  push: vi.fn(),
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
  it("strips markdown links/formatting and detects Devanagari for hi-IN TTS", () => {
    expect(
      stripMarkdownForSpeech("**Done!** [Open Will Studio](/ai/will-generator)\n- Step 1"),
    ).toBe("Done! Open Will Studio Step 1");
    expect(pickSpeechLang("आपका ड्राफ्ट तैयार है", "en-IN")).toBe("hi-IN");
    expect(pickSpeechLang("Your draft is ready", "en-IN")).toBe("en-IN");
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
