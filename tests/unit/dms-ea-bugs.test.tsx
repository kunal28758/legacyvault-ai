// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();
const apiPatchMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("r=11111111-1111-4111-8111-111111111111"),
}));

vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({ user: { twoFactorEnabled: true } }),
}));

vi.mock("@/hooks/use-reverified-action", () => ({
  isReverificationCancelled: () => false,
  useIsReverificationOpen: () => false,
  useReverifiedAction:
    () =>
    async <T,>(fn: () => Promise<T>) =>
      fn(),
}));

vi.mock("@/lib/client/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client/api-client")>();
  return {
    ...actual,
    apiClient: {
      ...actual.apiClient,
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: (...args: unknown[]) => apiPatchMock(...args),
    },
  };
});

import { EmergencyAccessView } from "@/app/(dashboard)/emergency-access/_components/emergency-access-view";
import { EmergencyVerifyForm } from "@/app/(public)/emergency-access/_components/emergency-verify-form";

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { qc, ...render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>) };
}

describe("DMS & Emergency Access bug regressions", () => {
  beforeEach(() => {
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiPatchMock.mockReset();
  });

  it("updates an existing emergency contact via PATCH (never POST 409) and validates timeout hours", async () => {
    const contact = {
      id: "cfg-1",
      beneficiaryId: "ben-1",
      beneficiaryName: "Asha",
      beneficiaryEmail: "asha@example.com",
      status: "ACTIVE",
      accessScope: { documents: [], assets: [], videos: [], planSections: ["personal-details"] },
      onTimeout: "WAIT",
      timeoutHours: null,
      requestExpiryHours: 72,
      accessDurationHours: 72,
      lastDesignationSentAt: null,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    apiGetMock.mockImplementation(async (url: string) => {
      if (url === "/emergency-access/contacts") {
        return { data: { contacts: [contact], requests: [] } };
      }
      if (url === "/beneficiaries") {
        return {
          data: {
            items: [
              {
                id: "ben-1",
                name: "Asha",
                relationship: "Sister",
                email: "asha@example.com",
                status: "ACTIVE",
              },
            ],
          },
        };
      }
      if (url === "/documents" || url === "/assets" || url === "/videos") {
        return { data: { items: [] } };
      }
      if (url === "/users/me/activity") return { data: { items: [] } };
      return { data: {} };
    });
    apiPatchMock.mockResolvedValue({
      data: { ...contact, onTimeout: "AUTO_GRANT", timeoutHours: 24 },
    });

    wrap(<EmergencyAccessView />);

    fireEvent.click(await screen.findByRole("button", { name: /edit rules/i }));
    fireEvent.click(screen.getByRole("radio", { name: /grant automatically after a timeout/i }));

    const timeoutInput = screen.getByLabelText(/timeout \(hours\)/i);
    fireEvent.change(timeoutInput, { target: { value: "0" } });
    expect(screen.getByText(/enter whole hours between 1 and 168/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /^save$/i }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    fireEvent.change(timeoutInput, { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith(
        "/emergency-access/contacts/cfg-1",
        expect.objectContaining({
          onTimeout: "AUTO_GRANT",
          timeoutHours: 24,
          requestExpiryHours: 72,
          accessDurationHours: 72,
        }),
      );
    });
    expect(apiPostMock).not.toHaveBeenCalled();
  });

  it("updates the query cache directly after OTP verification so status polling starts", async () => {
    apiGetMock.mockResolvedValue({ data: { status: "VERIFYING" } });
    apiPostMock.mockResolvedValue({ data: { status: "VERIFIED" } });

    const { qc } = wrap(<EmergencyVerifyForm />);

    const input = await screen.findByLabelText(/verification code/i);
    fireEvent.change(input, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /^verify$/i }));

    expect(await screen.findByText(/waiting for a decision/i)).toBeTruthy();
    expect(
      qc.getQueryData(["emergency-request-status", "11111111-1111-4111-8111-111111111111"]),
    ).toBe("VERIFIED");
  });
});
