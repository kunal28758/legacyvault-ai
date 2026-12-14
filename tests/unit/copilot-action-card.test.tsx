import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CopilotActionCard } from "@/components/ai/copilot-action-card";
import { VoiceInputButton } from "@/components/ai/voice-input-button";
import type { CopilotCommandResult } from "@/lib/types/ai";

const mockDownloads = vi.hoisted(() => ({
  calls: [] as { filename: string; size: number }[],
}));

vi.mock("@/lib/client/download", () => ({
  downloadFile: (blob: Blob, filename: string) => {
    mockDownloads.calls.push({ filename, size: blob.size });
  },
}));

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("CopilotActionCard", () => {
  beforeEach(() => {
    mockDownloads.calls.length = 0;
  });

  it("lets the user edit spoken will wishes inline, confirm draft creation, and open or export PDF", async () => {
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/export")) {
        return new Response("%PDF-1.7", {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": 'attachment; filename="legacyvault-ai-will-draft-draft-12.pdf"',
          },
        });
      }
      const body = JSON.parse(String(init?.body));
      expect(body).toEqual({
        input: "Give 100% savings to Priya Sharma",
        instructions: "",
        jurisdiction: "India",
      });
      return jsonResponse({
        id: "draft-123",
        currentVersion: {
          versionNumber: 1,
          content: { title: "Digital Will Draft" },
        },
      });
    });
    vi.stubGlobal("fetch", fetchSpy);

    const onExecuted = vi.fn();
    const onNavigate = vi.fn();
    const plan: CopilotCommandResult = {
      kind: "generate_will_draft",
      reply: "Review your will instructions below.",
      actionSummary: "Generate AI will draft",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: {
        input: "Give savings to Priya",
        instructions: "",
        jurisdiction: "India",
      },
      beneficiary: null,
      asset: null,
      missingFields: [],
      quickChips: ["Equal split"],
      provider: "gemini",
      model: "gemini-2.5-flash",
    };

    render(<CopilotActionCard plan={plan} onExecuted={onExecuted} onNavigate={onNavigate} />);

    const wishesInput = screen.getByLabelText("Your wishes & distribution instructions");
    fireEvent.change(wishesInput, {
      target: { value: "Give 100% savings to Priya Sharma" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Confirm & Generate Will Draft" }));

    await screen.findByText(/Digital Will Draft \(v1\) created/);
    expect(onExecuted).toHaveBeenCalledWith("generate_will_draft");

    fireEvent.click(screen.getByRole("button", { name: /Open in Will Studio/ }));
    expect(onNavigate).toHaveBeenCalledWith("/ai/will-generator?draftId=draft-123");

    fireEvent.click(screen.getByRole("button", { name: /Download Draft PDF/ }));
    await waitFor(() =>
      expect(mockDownloads.calls[0]).toEqual({
        filename: "legacyvault-ai-will-draft-draft-12.pdf",
        size: 8,
      }),
    );
  });

  it("validates missing beneficiary email inline before posting, then saves once completed", async () => {
    const fetchSpy = vi.fn(async () =>
      jsonResponse({
        id: "ben-1",
        name: "Rahul Sharma",
        invitationEmailSent: true,
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const plan: CopilotCommandResult = {
      kind: "create_beneficiary",
      reply: "Add Rahul's email to confirm.",
      actionSummary: "Add beneficiary Rahul Sharma",
      navigateRoute: null,
      navigateLabel: "",
      willDraft: null,
      beneficiary: {
        name: "Rahul Sharma",
        relationship: "Sibling",
        email: "",
        phone: "",
        notes: "",
      },
      asset: null,
      missingFields: ["Email address"],
      quickChips: [],
      provider: "gemini",
      model: "gemini-2.5-flash",
    };

    render(<CopilotActionCard plan={plan} />);

    fireEvent.click(screen.getByRole("button", { name: "Confirm & Add Beneficiary" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid email/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("name@example.com"), {
      target: { value: "rahul@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Add Beneficiary" }));

    await screen.findByText("Beneficiary added: Rahul Sharma");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe("VoiceInputButton", () => {
  it("switches EN/HI language, emits transcripts, and notifies onRecordingEnd", () => {
    const tracker: {
      instance: {
        lang: string;
        onresult: ((e: unknown) => void) | null;
        onend: (() => void) | null;
        start: ReturnType<typeof vi.fn>;
        stop: ReturnType<typeof vi.fn>;
      } | null;
    } = { instance: null };

    class MockSpeechRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => this.onend?.());
      constructor() {
        tracker.instance = this;
      }
    }

    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      MockSpeechRecognition;

    const onTranscript = vi.fn();
    const onRecordingEnd = vi.fn();

    render(
      <VoiceInputButton
        allowLanguageSwitch
        onTranscript={onTranscript}
        onRecordingEnd={onRecordingEnd}
      />,
    );

    const langBtn = screen.getByRole("button", { name: /Switch language/ });
    expect(langBtn).toHaveTextContent("EN");
    fireEvent.click(langBtn);
    expect(langBtn).toHaveTextContent("HI");

    fireEvent.click(screen.getByRole("button", { name: "Dictate with voice" }));
    expect(tracker.instance?.lang).toBe("hi-IN");

    tracker.instance?.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: "Meri will banao" } }],
    });
    expect(onTranscript).toHaveBeenCalledWith("Meri will banao");

    fireEvent.click(screen.getByRole("button", { name: "Stop voice dictation" }));
    expect(onRecordingEnd).toHaveBeenCalledWith(true);

    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });
});
