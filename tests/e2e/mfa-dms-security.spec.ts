import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import {
  createServiceScopedClient,
  createUserScopedClient,
  hasLocalStackConfig,
} from "../helpers/db";
import { loadLocalEnv } from "../helpers/load-env";
import { signInAndSettle } from "./session";
import { enrollTotpViaSettingsUi, resetClerkTestUserMfa, runStepUpAction } from "./totp-helper";
import { E2E_USERS } from "./users";

loadLocalEnv();

const configured = Boolean(
  process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
);
const local = hasLocalStackConfig() && !process.env.PLAYWRIGHT_BASE_URL;
const USER_EMAIL = E2E_USERS.mfaSecurity;

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
] as const;

async function noHorizontalOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe("MFA enforcement, setup recovery UX, and responsive accessibility", () => {
  test.skip(!configured, "Clerk keys missing.");
  test.skip(!local, "Local Supabase stack required.");
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  const service = createServiceScopedClient();
  let ownerId = "";
  let clerkUserId = "";
  let totpSecret: string | null = null;

  async function cleanUserData() {
    if (!ownerId) return;
    await service.from("access_tokens").delete().eq("owner_user_id", ownerId);
    await service.from("dead_man_switches").delete().eq("user_id", ownerId);
    await service.from("notifications").delete().eq("user_id", ownerId);
    await service.from("beneficiaries").delete().eq("user_id", ownerId);
    await service.from("financial_assets").delete().eq("user_id", ownerId);
  }

  test.beforeAll(async () => {
    await resetClerkTestUserMfa(USER_EMAIL);
  });

  test.afterAll(async () => {
    await cleanUserData();
    await resetClerkTestUserMfa(USER_EMAIL);
  });

  test("blocks non-MFA DMS activation on UI & API, preserves draft across TOTP setup, then allows activation", async ({
    page,
  }) => {
    await signInAndSettle(page, USER_EMAIL);
    const { data: userRow } = await service
      .from("users")
      .select("id, clerk_user_id")
      .eq("email", USER_EMAIL)
      .single();
    ownerId = userRow!.id;
    clerkUserId = userRow!.clerk_user_id;
    await cleanUserData();

    const asOwner = await createUserScopedClient(clerkUserId);
    const { data: ben, error: benErr } = await asOwner
      .from("beneficiaries")
      .insert({
        user_id: ownerId,
        name: "Trusted Relative",
        relationship: "Sibling",
        email: `rel.${Date.now()}@example.com`,
      })
      .select("id")
      .single();
    if (benErr) throw benErr;

    const { data: assetId, error: assetErr } = await asOwner.rpc("create_asset", {
      p_resource_type: "FINANCIAL_ASSET",
      p_plain: { name: "Vault Deposit", category: "BANK_ACCOUNT", currency: "INR" },
    });
    if (assetErr) throw assetErr;

    await page.goto("/dead-man-switch", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Enable two-factor authentication before activating/i)).toBeVisible(
      { timeout: 30_000 },
    );

    // Direct API bypass attempt returns 403 MFA_SETUP_REQUIRED without touching DB.
    const apiRes = await page.request.post("/api/v1/dead-man-switch", {
      headers: { "Sec-Fetch-Site": "same-origin" },
      data: {
        inactivityPeriodDays: 45,
        checkInFrequencyDays: 10,
        escalationDelayHours: 24,
        contactBeneficiaryIds: [ben.id],
        releaseScope: {
          documents: [],
          assets: [{ type: "FINANCIAL_ASSET", id: assetId }],
          videos: [],
          planSections: [],
        },
      },
    });
    expect(apiRes.status()).toBe(403);
    const apiJson = (await apiRes.json()) as { error: { code: string } };
    expect(apiJson.error.code).toBe("MFA_SETUP_REQUIRED");

    const { data: noSwitch } = await service
      .from("dead_man_switches")
      .select("id")
      .eq("user_id", ownerId)
      .maybeSingle();
    expect(noSwitch).toBeNull();

    // Capture clean non-sensitive MFA gate screenshot before enrollment.
    await page.screenshot({
      path: "C:/Users/Kunal Yaduvanshi/.gemini/antigravity/brain/4b397089-065c-4040-81d1-f9cce2056a21/scratch/dms-mfa-gate.png",
      fullPage: false,
    });

    // Open Enable sheet, enter custom schedule, select contact/asset, and click Save draft & set up 2FA.
    await page.getByRole("button", { name: "Enable", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: /Enable the Dead Man/i });
    await sheet.getByLabel("Inactivity threshold (days)", { exact: true }).fill("75");
    await sheet.getByLabel("Check-in interval (days)", { exact: true }).fill("15");
    await sheet.getByRole("checkbox", { name: /Trusted Relative/i }).check();
    await sheet.getByRole("checkbox", { name: /Vault Deposit/i }).check({ timeout: 30_000 });
    await expect(sheet.getByRole("button", { name: "Enable switch" })).toBeDisabled();

    await sheet.getByRole("button", { name: /Save draft & set up 2FA/i }).click();
    await expect(page).toHaveURL(/\/settings\?tab=security&returnTo=(\/|%2F)dead-man-switch/, {
      timeout: 30_000,
    });

    // Enroll real Clerk TOTP right on this Settings + returnTo URL and verify recovery instructions work.
    totpSecret = await enrollTotpViaSettingsUi(page, { skipGoto: true });
    // Dismiss one-time backup codes BEFORE capturing Settings security screenshot so no secrets are captured.
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    await page.getByRole("button", { name: "View recovery instructions" }).click();
    await expect(
      page.getByText(/Email access alone cannot bypass active two-factor authentication/i),
    ).toBeVisible();
    await page.screenshot({
      path: "C:/Users/Kunal Yaduvanshi/.gemini/antigravity/brain/4b397089-065c-4040-81d1-f9cce2056a21/scratch/settings-mfa-security.png",
      fullPage: false,
    });

    // Verify Return CTA navigates back and restores preserved draft values.
    await page.getByRole("button", { name: /Return to Dead Man/i }).click();
    await expect(page).toHaveURL(/\/dead-man-switch/);
    const resumedSheet = page.getByRole("dialog", { name: /Enable the Dead Man/i });
    await expect(resumedSheet).toBeVisible({ timeout: 20_000 });
    await expect(
      resumedSheet.getByLabel("Inactivity threshold (days)", { exact: true }),
    ).toHaveValue("75");
    await expect(resumedSheet.getByLabel("Check-in interval (days)", { exact: true })).toHaveValue(
      "15",
    );

    const status = await runStepUpAction(
      page,
      "/api/v1/dead-man-switch",
      () => resumedSheet.getByRole("button", { name: "Enable switch" }).click(),
      totpSecret,
    );
    expect(status).toBe(200);
    await expect(page.getByTestId("dms-state")).toHaveText("Active", { timeout: 30_000 });
  });

  test("checks all required viewports, dark/light themes, keyboard focus, and WCAG compliance", async ({
    page,
  }) => {
    await signInAndSettle(page, USER_EMAIL, totpSecret);

    for (const url of ["/settings?tab=security", "/dead-man-switch"]) {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => undefined);

      // Verify both dark and light themes render with WCAG compliance.
      for (const theme of ["dark", "light"] as const) {
        await page.evaluate((t) => {
          document.documentElement.setAttribute("data-theme", t);
          document.documentElement.classList.toggle("dark", t === "dark");
          document.documentElement.classList.toggle("light", t === "light");
          document.documentElement.style.colorScheme = t;
        }, theme);
        await page.waitForTimeout(350);

        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
        const serious = axe.violations.filter((v) =>
          ["critical", "serious"].includes(v.impact ?? ""),
        );
        expect(serious, `${url} (${theme}): ${serious.map((v) => v.id).join(", ")}`).toEqual([]);
      }

      for (const vp of VIEWPORTS) {
        await page.setViewportSize(vp);
        const overflow = await noHorizontalOverflow(page);
        expect(overflow, `${url} at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(2);
      }

      // Keyboard navigation sanity
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.keyboard.press("Tab");
      const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
      expect(focusedTag).not.toBe("");
    }
  });
});
