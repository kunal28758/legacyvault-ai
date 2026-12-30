import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CopilotActionCard } from "@/components/ai/copilot-action-card";
import { VoiceInputButton } from "@/components/ai/voice-input-button";
import type { CopilotCommandResult } from "@/lib/types/ai";

const mockReverify = vi.hoisted(() => ({
  calls: [] as string[],
}));

vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({
    __internal_openReverification: ({
      level,
      afterVerification,
    }: {
      level: string;
      afterVerification: () => void;
    }) => {
      mockReverify.calls.push(level);
      afterVerification();
    },
  }),
}));

const mockDownloads = vi.hoisted(() => ({
  calls: [] as { filename: string; size: number }[],
}));

vi.mock("@/lib/client/download", () => ({
  downloadFile: (blob: Blob, filename: string) => {
    mockDownloads.calls.push({ filename, size: blob.size });
  },
}));

function makePlan(overrides: Partial<CopilotCommandResult>): CopilotCommandResult {
  return {
    kind: "answer",
    reply: "Review below.",
    actionSummary: "",
    navigateRoute: null,
    navigateLabel: "",
    willDraft: null,
    willAction: null,
    beneficiary: null,
    inviteBeneficiary: null,
    asset: null,
    assignment: null,
    dmsControl: null,
    emergencyContact: null,
    emergencyDecision: null,
    lifeEvent: null,
    notifications: null,
    documentAnalysis: null,
    compareDocuments: null,
    askDocument: null,
    shareDocument: null,
    advisorReview: null,
    exportAccount: null,
    assignVideo: null,
    missingFields: [],
    quickChips: [],
    provider: "gemini",
    model: "gemini-2.5-flash",
    ...overrides,
  };
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("CopilotActionCard", () => {
  beforeEach(() => {
    mockDownloads.calls.length = 0;
    mockReverify.calls.length = 0;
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
    const plan = makePlan({
      kind: "generate_will_draft",
      reply: "Review your will instructions below.",
      actionSummary: "Generate AI will draft",
      willDraft: {
        input: "Give savings to Priya",
        instructions: "",
        jurisdiction: "India",
      },
      quickChips: ["Equal split"],
    });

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

    const plan = makePlan({
      kind: "create_beneficiary",
      reply: "Add Rahul's email to confirm.",
      actionSummary: "Add beneficiary Rahul Sharma",
      beneficiary: {
        name: "Rahul Sharma",
        relationship: "Sibling",
        email: "",
        phone: "",
        notes: "",
      },
      missingFields: ["Email address"],
    });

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

  it("supports asset assignment, life-event recording preserving preferences, and notifications", async () => {
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/beneficiaries")) {
        return jsonResponse({
          items: [{ id: "ben-1", name: "Priya Sharma", relationship: "Spouse", status: "ACTIVE" }],
        });
      }
      if (url.includes("/assets/financial?") || url.endsWith("/assets/financial")) {
        return jsonResponse({
          items: [
            {
              asset: { id: "asset-1", name: "HDFC Savings" },
              assignments: [],
              allocatedPercentage: 0,
              remainingPercentage: 100,
            },
          ],
          total: 1,
          page: 1,
          limit: 100,
        });
      }
      if (url.includes("/assets/financial/asset-1/assign")) {
        expect(JSON.parse(String(init?.body))).toEqual({
          beneficiaryId: "ben-1",
          allocationPercentage: 100,
          confirmed: true,
        });
        return jsonResponse({ id: "assign-1" });
      }
      if (url.includes("/users/me/preferences")) {
        const body = JSON.parse(String(init?.body)) as { preferences: Record<string, unknown> };
        // Only the changed key is sent; the server shallow-merges into existing preferences.
        expect(body.preferences).not.toHaveProperty("compactSidebar");
        expect(Array.isArray(body.preferences.lifeEvents)).toBe(true);
        return jsonResponse({});
      }
      if (url.includes("/users/me")) {
        return jsonResponse({ preferences: { compactSidebar: true, lifeEvents: [] } });
      }
      if (url.includes("/notifications/read")) {
        return jsonResponse({ updated: 1, unreadCount: 0 });
      }
      if (url.includes("/notifications")) {
        return jsonResponse({
          items: [{ id: "n-1", title: "DMS Active", content: "Check-in due in 5 days" }],
          unreadCount: 1,
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchSpy);

    const assignPlan = makePlan({
      kind: "assign_beneficiary",
      reply: "Review asset assignment.",
      actionSummary: "Assign Priya to HDFC Savings",
      assignment: {
        assetHint: "HDFC",
        assetType: "financial",
        beneficiaryHint: "Priya",
        allocationPercentage: 100,
      },
    });

    const { unmount } = render(<CopilotActionCard plan={assignPlan} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm Assignment" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm Assignment" }));
    await screen.findByText("Assigned Priya Sharma to HDFC Savings");
    unmount();

    const lifePlan: CopilotCommandResult = {
      ...assignPlan,
      kind: "record_life_event",
      actionSummary: "Record Property event",
      assignment: null,
      lifeEvent: { eventType: "PROPERTY", occurredOn: "2026-12-15" },
    };
    const r2 = render(<CopilotActionCard plan={lifePlan} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Record Event" }));
    await screen.findByText("Life event recorded: New property");
    r2.unmount();

    const speakMock = vi.fn();
    let pendingHandlers: { confirm: () => void; cancel: () => void } | null = null;
    const notifPlan: CopilotCommandResult = {
      ...assignPlan,
      kind: "notifications_action",
      actionSummary: "Review unread notifications",
      assignment: null,
      notifications: { markAllRead: true },
    };
    render(
      <CopilotActionCard
        plan={notifPlan}
        onSpeakText={speakMock}
        isLatestPending
        onRegisterPending={(h) => {
          pendingHandlers = h;
        }}
      />,
    );
    await screen.findByText(/1 unread notification/);
    fireEvent.click(screen.getByRole("button", { name: /Read notifications aloud/ }));
    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(pendingHandlers).not.toBeNull();
    pendingHandlers!.confirm();
    await screen.findByText("Notifications marked as read");
    expect(pendingHandlers).toBeNull();
  });

  it("handles Phase 3 will confirm with Clerk step-up reverification, document compare, advisor invite, and DMS pause", async () => {
    let confirmAttempts = 0;
    const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/ai/will-generator/drafts")) {
        return jsonResponse({
          items: [
            {
              id: "draft-9",
              title: "Family Will Draft",
              status: "DRAFT",
              currentVersionId: "ver-9",
              versionCount: 1,
            },
          ],
        });
      }
      if (url.endsWith("/legacy-plans")) {
        return jsonResponse({ current: null, plans: [], versions: [] });
      }
      if (url.endsWith("/ai/will-generator/drafts/draft-9/confirm")) {
        confirmAttempts += 1;
        if (confirmAttempts === 1) {
          return new Response(
            JSON.stringify({
              success: false,
              error: {
                code: "REVERIFICATION_REQUIRED",
                message: "Please verify again.",
                details: { level: "strict" },
              },
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          );
        }
        expect(JSON.parse(String(init?.body))).toEqual({ confirmed: true, versionId: "ver-9" });
        return jsonResponse({ id: "draft-9", title: "Family Will Draft" });
      }
      if (url.includes("/documents") && (!init?.method || init.method === "GET")) {
        return jsonResponse({
          items: [
            { id: "doc-1", name: "Term Policy" },
            { id: "doc-2", name: "Property Deed" },
          ],
        });
      }
      if (url.endsWith("/ai/documents/compare")) {
        expect(JSON.parse(String(init?.body))).toEqual({ documentIds: ["doc-1", "doc-2"] });
        return jsonResponse({
          documents: [
            { id: "doc-1", name: "Term Policy" },
            { id: "doc-2", name: "Property Deed" },
          ],
          data: {
            summary: "Both reference the primary nominee.",
            similarities: ["Same owner name"],
            differences: [{ topic: "Asset", documentA: "Policy", documentB: "Deed" }],
            conflicts: [],
            confidence: "high",
          },
          grounding: { checked: 1, verified: 1, unverified: [] },
          truncated: false,
          provider: "gemini",
          model: "gemini-2.5-flash",
          createdAt: "2026-12-15T10:00:00Z",
        });
      }
      if (url.endsWith("/advisor/reviews")) {
        return jsonResponse({
          review: {
            id: "rev-1",
            advisorName: "Adv. Arjun",
            advisorRole: "LEGAL_ADVISOR",
          },
          shareUrl: "http://localhost:3000/advisor#t=abc123",
        });
      }
      if (url.endsWith("/dead-man-switch/pause")) {
        return jsonResponse({ status: "PAUSED" });
      }
      return jsonResponse({});
    });
    vi.stubGlobal("fetch", fetchSpy);

    const willPlan = makePlan({
      kind: "will_action",
      actionSummary: "Confirm AI will draft",
      willAction: {
        action: "confirm",
        draftHint: "Family",
        instructions: "",
        jurisdiction: "",
        acknowledgeIncomplete: false,
      },
    });
    const r1 = render(<CopilotActionCard plan={willPlan} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm & Run Will Action" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Run Will Action" }));
    await screen.findByText("Family Will Draft confirmed");
    expect(mockReverify.calls).toEqual(["first_factor"]);
    expect(confirmAttempts).toBe(2);
    r1.unmount();

    const cmpPlan = makePlan({
      kind: "compare_documents",
      actionSummary: "Compare Term Policy & Property Deed",
      compareDocuments: { documentAHint: "Term", documentBHint: "Property" },
    });
    const r2 = render(<CopilotActionCard plan={cmpPlan} />);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm & Compare Documents" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Compare Documents" }));
    await screen.findByText(/Compared: Term Policy vs Property Deed/);
    r2.unmount();

    const advPlan = makePlan({
      kind: "advisor_review",
      actionSummary: "Invite advisor Adv. Arjun",
      advisorReview: {
        advisorName: "Adv. Arjun",
        advisorEmail: "arjun@law.in",
        advisorRole: "LEGAL_ADVISOR",
        expiresInDays: 14,
      },
    });
    const r3 = render(<CopilotActionCard plan={advPlan} />);
    fireEvent.click(screen.getByRole("button", { name: "Create Advisor Review Link" }));
    await screen.findByText(/Advisor review created for Adv\. Arjun/);
    expect(screen.getByText("http://localhost:3000/advisor#t=abc123")).toBeInTheDocument();
    r3.unmount();

    const dmsPlan = makePlan({
      kind: "dms_control",
      actionSummary: "Pause Dead Man's Switch",
      dmsControl: { action: "pause" },
    });
    render(<CopilotActionCard plan={dmsPlan} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm Switch Update" }));
    await screen.findByText(/Dead Man's Switch: paused/);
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
