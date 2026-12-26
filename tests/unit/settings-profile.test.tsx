// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replaceMock = vi.fn();
let currentTab = "profile";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(`tab=${currentTab}`),
}));

vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({ openUserProfile: vi.fn(), signOut: vi.fn() }),
  useSession: () => ({ session: { id: "sess-1" } }),
  useUser: () => ({ user: { twoFactorEnabled: false } }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "dark", setTheme: vi.fn() }),
}));

vi.mock("@/hooks/use-clerk-sessions", () => ({
  useClerkSessions: () => ({ sessions: [], loading: false, revoke: vi.fn() }),
}));

vi.mock("@/hooks/use-reverified-action", () => ({
  isReverificationCancelled: () => false,
  useIsReverificationOpen: () => false,
  useReverifiedAction:
    () =>
    async <T,>(fn: () => Promise<T>) =>
      fn(),
}));

const apiGetMock = vi.fn();
const apiPatchMock = vi.fn();

vi.mock("@/lib/client/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client/api-client")>();
  return {
    ...actual,
    apiClient: {
      ...actual.apiClient,
      get: (...args: unknown[]) => apiGetMock(...args),
      patch: (...args: unknown[]) => apiPatchMock(...args),
    },
  };
});

import { SettingsView } from "@/app/(dashboard)/settings/_components/settings-view";
import type { UserProfile } from "@/hooks/use-profile";
import { ApiError } from "@/lib/client/api-client";

const BASE_PROFILE: UserProfile = {
  id: "u1",
  email: "owner@example.com",
  emailVerified: true,
  name: "Kunal",
  mfaEnabled: false,
  role: "USER",
  dateOfBirth: null,
  phone: null,
  alternateEmail: null,
  address: { line1: "12 MG Road" },
  familyInfo: null,
  preferences: {},
  notificationPreferences: {},
  securityPreferences: {},
  hasIdentificationDetails: false,
  onboardingCompletedAt: null,
  lastLoginAt: null,
  deletionRequestedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};

function renderSettings(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsView
        user={{ name: "Kunal", email: "owner@example.com", imageUrl: null }}
        clerkEnabled
      />
    </QueryClientProvider>,
  );
}

describe("SettingsView ProfileForm persistence", () => {
  beforeEach(() => {
    currentTab = "profile";
    replaceMock.mockReset();
    apiGetMock.mockReset();
    apiPatchMock.mockReset();
  });

  it("saves phone, alternate email, DOB, city and country while preserving existing address fields and updates cache immediately", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const savedProfile: UserProfile = {
      ...BASE_PROFILE,
      phone: "7367855797",
      alternateEmail: "backup@example.com",
      dateOfBirth: "2002-05-16",
      address: { line1: "12 MG Road", city: "Gwalior", country: "India" },
    };
    apiGetMock.mockResolvedValue({ data: BASE_PROFILE });
    apiPatchMock.mockResolvedValue({ data: savedProfile });

    const { rerender } = renderSettings(queryClient);

    fireEvent.change(await screen.findByLabelText(/phone/i), { target: { value: "7367855797" } });
    fireEvent.change(screen.getByLabelText(/alternate email/i), {
      target: { value: "BACKUP@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: "2002-05-16" } });
    fireEvent.change(screen.getByLabelText(/city/i), { target: { value: "Gwalior" } });
    fireEvent.change(screen.getByLabelText(/country/i), { target: { value: "India" } });

    expect(screen.getByText(/unsaved changes/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /save profile/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith("/users/me", {
        phone: "7367855797",
        alternateEmail: "backup@example.com",
        dateOfBirth: "2002-05-16",
        address: { line1: "12 MG Road", city: "Gwalior", country: "India" },
      });
    });

    await waitFor(() => {
      expect(screen.queryByText(/unsaved changes/i)).toBeNull();
    });

    // Switch away to Preferences and back to Profile — saved values stay immediately
    currentTab = "preferences";
    rerender(
      <QueryClientProvider client={queryClient}>
        <SettingsView
          user={{ name: "Kunal", email: "owner@example.com", imageUrl: null }}
          clerkEnabled
        />
      </QueryClientProvider>,
    );
    currentTab = "profile";
    rerender(
      <QueryClientProvider client={queryClient}>
        <SettingsView
          user={{ name: "Kunal", email: "owner@example.com", imageUrl: null }}
          clerkEnabled
        />
      </QueryClientProvider>,
    );

    expect((screen.getByLabelText(/city/i) as HTMLInputElement).value).toBe("Gwalior");
    expect((screen.getByLabelText(/country/i) as HTMLInputElement).value).toBe("India");
    expect((screen.getByLabelText(/phone/i) as HTMLInputElement).value).toBe("7367855797");
  });

  it("keeps unsaved edits when switching tabs and keeps draft on save failure", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    apiGetMock.mockResolvedValue({ data: BASE_PROFILE });
    apiPatchMock.mockRejectedValue(
      new ApiError(500, { code: "INTERNAL_ERROR", message: "Server busy" }),
    );

    const { rerender } = renderSettings(queryClient);

    fireEvent.change(await screen.findByLabelText(/city/i), { target: { value: "Indore" } });

    currentTab = "preferences";
    rerender(
      <QueryClientProvider client={queryClient}>
        <SettingsView
          user={{ name: "Kunal", email: "owner@example.com", imageUrl: null }}
          clerkEnabled
        />
      </QueryClientProvider>,
    );
    currentTab = "profile";
    rerender(
      <QueryClientProvider client={queryClient}>
        <SettingsView
          user={{ name: "Kunal", email: "owner@example.com", imageUrl: null }}
          clerkEnabled
        />
      </QueryClientProvider>,
    );

    expect((screen.getByLabelText(/city/i) as HTMLInputElement).value).toBe("Indore");

    fireEvent.click(screen.getByRole("button", { name: /save profile/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Server busy");
    });
    expect((screen.getByLabelText(/city/i) as HTMLInputElement).value).toBe("Indore");
  });
});
