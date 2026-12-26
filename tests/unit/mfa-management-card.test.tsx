import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MfaManagementCard } from "@/components/security/mfa-management-card";
import { Providers } from "@/components/providers";

const clerkMocks = vi.hoisted(() => ({
  twoFactorEnabled: false,
  totpEnabled: false,
  backupCodeEnabled: false,
  createTOTP: vi.fn(),
  verifyTOTP: vi.fn(),
  disableTOTP: vi.fn(),
  createBackupCode: vi.fn(),
  openUserProfile: vi.fn(),
  openReverification: vi.fn(),
  dmsStatus: null as string | null,
  dmsRequiresMfa: false,
  revokedSessionsCount: 2,
  refreshCalls: 0,
  revokeCalls: 0,
}));

vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({
    loaded: true,
    openUserProfile: clerkMocks.openUserProfile,
    __internal_openReverification: clerkMocks.openReverification,
  }),
  useUser: () => ({
    isLoaded: true,
    user: {
      id: "clerk_1",
      twoFactorEnabled: clerkMocks.twoFactorEnabled,
      totpEnabled: clerkMocks.totpEnabled,
      backupCodeEnabled: clerkMocks.backupCodeEnabled,
      createTOTP: clerkMocks.createTOTP,
      verifyTOTP: clerkMocks.verifyTOTP,
      disableTOTP: clerkMocks.disableTOTP,
      createBackupCode: clerkMocks.createBackupCode,
    },
  }),
}));

function jsonOk(data: unknown) {
  return new Response(JSON.stringify({ success: true, data, meta: { correlationId: "t" } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MfaManagementCard", () => {
  beforeEach(() => {
    window.matchMedia =
      window.matchMedia ||
      ((query: string) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList);
    clerkMocks.twoFactorEnabled = false;
    clerkMocks.totpEnabled = false;
    clerkMocks.backupCodeEnabled = false;
    clerkMocks.dmsStatus = null;
    clerkMocks.dmsRequiresMfa = false;
    clerkMocks.refreshCalls = 0;
    clerkMocks.revokeCalls = 0;
    clerkMocks.createTOTP.mockReset();
    clerkMocks.verifyTOTP.mockReset();
    clerkMocks.disableTOTP.mockReset();
    clerkMocks.createBackupCode.mockReset();
    clerkMocks.openUserProfile.mockReset();
    clerkMocks.openReverification.mockReset();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/users/me/security-status")) {
          return jsonOk({
            mfaEnrolled: clerkMocks.twoFactorEnabled,
            twoFactorEnabled: clerkMocks.twoFactorEnabled,
            totpEnabled: clerkMocks.totpEnabled,
            backupCodeEnabled: clerkMocks.backupCodeEnabled,
            supportedSecondFactors: ["totp", "backup_code"],
            unsupportedSecondFactors: ["phone_code", "passkey"],
            dmsStatus: clerkMocks.dmsStatus,
            dmsRequiresMfa: clerkMocks.dmsRequiresMfa,
            recoveryHoldUntil: null,
            activeSessionsCount: 3,
          });
        }
        if (url.includes("/users/me/refresh") && init?.method === "POST") {
          clerkMocks.refreshCalls += 1;
          return jsonOk({ id: "user_1", mfaEnabled: clerkMocks.twoFactorEnabled });
        }
        if (url.includes("/users/me/revoke-other-sessions") && init?.method === "POST") {
          clerkMocks.revokeCalls += 1;
          return jsonOk({ revokedCount: clerkMocks.revokedSessionsCount });
        }
        return jsonOk({});
      }),
    );
  });

  it("enrolls TOTP inline, validates 6-digit input, shows one-time backup codes, and offers safe return navigation", async () => {
    clerkMocks.createTOTP.mockResolvedValue({
      id: "totp_1",
      secret: "JBSWY3DPEHPK3PXP",
      uri: "otpauth://totp/LegacyVault:owner@example.com?secret=JBSWY3DPEHPK3PXP",
      verified: false,
    });
    clerkMocks.verifyTOTP.mockImplementation(async () => {
      clerkMocks.twoFactorEnabled = true;
      clerkMocks.totpEnabled = true;
      clerkMocks.backupCodeEnabled = true;
      return {
        id: "totp_1",
        verified: true,
        backupCodes: ["CODE-1111", "CODE-2222"],
      };
    });

    render(
      <Providers>
        <MfaManagementCard clerkEnabled liveMfaEnabled={false} returnTo="/dead-man-switch" />
      </Providers>,
    );

    expect(screen.getByRole("button", { name: /Return to Dead Man/i })).toHaveAttribute(
      "href",
      "/dead-man-switch",
    );
    expect(screen.getByText(/SMS and Passkeys are unavailable/i)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Set up authenticator app here/i }));

    await screen.findByText(/JBSW Y3DP EHPK 3PXP/);

    // Invalid short code shows client validation without calling Clerk.
    const input = screen.getByLabelText(/Enter 6-digit verification code/i);
    fireEvent.change(input, { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & enable/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/6-digit verification code/i);
    expect(clerkMocks.verifyTOTP).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "654321" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify & enable/i }));

    await screen.findByText("Save your backup recovery codes now");
    expect(screen.getByText("CODE-1111")).toBeVisible();
    expect(screen.getByText("CODE-2222")).toBeVisible();
    expect(clerkMocks.verifyTOTP).toHaveBeenCalledWith({ code: "654321" });
    await waitFor(() => expect(clerkMocks.refreshCalls).toBe(1));
  });

  it("blocks in-app authenticator removal while DMS is active and renders recovery guide", async () => {
    clerkMocks.twoFactorEnabled = true;
    clerkMocks.totpEnabled = true;
    clerkMocks.backupCodeEnabled = true;
    clerkMocks.dmsStatus = "ACTIVE";
    clerkMocks.dmsRequiresMfa = true;

    render(
      <Providers>
        <MfaManagementCard clerkEnabled liveMfaEnabled returnTo={null} />
      </Providers>,
    );

    await screen.findByText(/Blocked while Dead Man's Switch is ACTIVE/i);
    expect(screen.queryByRole("button", { name: /Remove authenticator/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /View recovery instructions/i }));
    expect(
      screen.getByText(/Email access alone cannot bypass active two-factor authentication/i),
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Sign out all other sessions/i }));
    await waitFor(() => expect(clerkMocks.revokeCalls).toBe(1));
  });

  it("opens Clerk reverification modal and retries createTOTP on session_reverification_required", async () => {
    clerkMocks.createTOTP
      .mockRejectedValueOnce({
        errors: [
          {
            code: "session_reverification_required",
            message: "You need to provide additional verification to perform this operation",
          },
        ],
      })
      .mockResolvedValueOnce({
        secret: "JBSWY3DPEHPK3PXP",
        uri: "otpauth://totp/LegacyVault:owner@example.com?secret=JBSWY3DPEHPK3PXP",
      });
    clerkMocks.openReverification.mockImplementation(
      ({ afterVerification }: { afterVerification: () => void }) => {
        afterVerification();
      },
    );

    render(
      <Providers>
        <MfaManagementCard clerkEnabled liveMfaEnabled={false} returnTo={null} />
      </Providers>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Set up authenticator app here/i }));

    await screen.findByText(/JBSW Y3DP EHPK 3PXP/i);
    expect(clerkMocks.openReverification).toHaveBeenCalledWith(
      expect.objectContaining({ level: "first_factor" }),
    );
    expect(clerkMocks.createTOTP).toHaveBeenCalledTimes(2);
  });

  it("rejects unsafe external returnTo paths (open-redirect defense)", () => {
    render(
      <Providers>
        <MfaManagementCard clerkEnabled liveMfaEnabled={false} returnTo="//evil.example.com" />
      </Providers>,
    );
    expect(screen.queryByRole("button", { name: /Return to Dead Man/i })).not.toBeInTheDocument();
  });
});
