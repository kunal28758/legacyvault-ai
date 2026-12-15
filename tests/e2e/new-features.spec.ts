import { readFile } from "node:fs/promises";

import { expect, test, type Browser, type Page } from "@playwright/test";

import { loadLocalEnv } from "../helpers/load-env";
import { signInAndSettle } from "./session";
import { E2E_USERS } from "./users";

/**
 * Authenticated end-to-end journeys for the new feature suite:
 * - Beneficiary View Simulator (dry-run mode across release scopes)
 * - Legacy Plan Will PDF export + Advisor Review invite, public portal comment, resolve & revoke
 * - Client-side Zero-Knowledge file encryption upload, wrong-passphrase refusal & local decrypt
 * - Settings backup reminder channels + Video Legacy browser recorder entry
 * - Live AI Will Studio draft generation & PDF export (@ai-provider)
 */
loadLocalEnv();

const configured = Boolean(
  process.env.CLERK_SECRET_KEY && process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
);
const unique = Date.now().toString(36);

async function dismissToasts(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 30_000 });
}

async function openAdvisorContext(
  browser: Browser,
  shareUrl: string,
): Promise<{ context: Awaited<ReturnType<Browser["newContext"]>>; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(shareUrl);
  return { context, page };
}

test.describe("new features — authenticated journeys", () => {
  test.skip(
    !configured,
    "Clerk development keys are not configured — see docs/DEPLOYMENT.md § Clerk.",
  );
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(180_000);
    await signInAndSettle(page, E2E_USERS.features);
  });

  test("beneficiary simulator previews release modes without sending a link", async ({ page }) => {
    const heirName = `E2E Preview ${unique}`;
    const heirEmail = `e2e-preview-${unique}@example.com`;

    await page.goto("/beneficiaries");
    await expect(page.getByRole("heading", { name: "Beneficiaries" })).toBeVisible({
      timeout: 30_000,
    });

    await page
      .getByRole("button", { name: /Add (your first )?beneficiary/ })
      .first()
      .click();
    await page.getByLabel("Full name").fill(heirName);
    await page.locator('[data-slot="select-trigger"]').click();
    await page.getByRole("option", { name: "Sibling", exact: true }).click();
    await page.getByLabel("Email").fill(heirEmail);
    await page.getByRole("button", { name: "Add beneficiary", exact: true }).last().click();

    await expect(page.getByRole("table").locator("tr", { hasText: heirName })).toBeVisible({
      timeout: 30_000,
    });
    await dismissToasts(page);

    await page.getByRole("button", { name: `Actions for ${heirName}` }).click();
    await page.getByRole("menuitem", { name: "Simulate portal view" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`Recipient view simulator · ${heirName}`)).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      dialog.getByText(/Encrypted account numbers, credentials, and private notes/),
    ).toBeVisible({ timeout: 30_000 });

    await dialog.getByRole("tab", { name: "DMS release" }).click();
    await expect(dialog.getByText(/Simulating recipient scope|Eligible|restricted/i)).toBeVisible({
      timeout: 20_000,
    });
    await dialog.getByRole("tab", { name: "Emergency access" }).click();
    await expect(dialog.getByText(/Simulating recipient scope|Eligible|restricted/i)).toBeVisible({
      timeout: 20_000,
    });

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Clean up beneficiary
    await page.getByRole("button", { name: `Actions for ${heirName}` }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    const confirmDialog = page.getByRole("dialog");
    await confirmDialog.getByRole("checkbox").check();
    await confirmDialog.getByRole("button", { name: "Remove beneficiary" }).click();
    await expect(confirmDialog).toBeHidden({ timeout: 30_000 });
  });

  test("will PDF exports and advisor link supports public comments, resolve, and revoke", async ({
    page,
    browser,
  }) => {
    // Ensure a legacy plan draft exists via the guided wizard
    await page.goto("/legacy-plan/wizard?step=1");
    await expect(page.getByRole("heading", { name: "Personal Details" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel("Full legal name").fill(`E2E Owner ${unique}`);
    await page.getByLabel("Date of birth").fill("1982-06-15");
    await page.getByLabel("Street address").fill("42MG Road");
    await page.getByLabel("City").fill("Bengaluru");
    await page.getByLabel("Country").fill("India");
    await expect(page.getByRole("status").filter({ hasText: /Saved/ })).toBeVisible({
      timeout: 30_000,
    });

    await page.goto("/legacy-plan");
    await expect(page.getByRole("heading", { name: "Legacy plan" })).toBeVisible({
      timeout: 30_000,
    });

    // Export Will PDF and verify genuine PDF magic header
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export PDF" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const pdfPath = await download.path();
    expect(pdfPath).toBeTruthy();
    const pdfBytes = await readFile(pdfPath!);
    expect(pdfBytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");

    // Create a read-only Advisor Review link
    const advisorName = `Adv. E2E ${unique}`;
    const advisorEmail = `advisor-${unique}@example.com`;
    await page.getByLabel("Full name").fill(advisorName);
    await page.getByLabel("Email").fill(advisorEmail);
    await page.getByRole("button", { name: "Create review link" }).click();

    const shareNotice = page.getByText(/\/advisor#t=/);
    await expect(shareNotice).toBeVisible({ timeout: 30_000 });
    const rawShareUrl = (await shareNotice.textContent())?.trim() ?? "";
    expect(rawShareUrl).toContain("/advisor#t=");

    // Open in an unauthenticated browser context (no Clerk session)
    const { context: advisorCtx, page: advisorPage } = await openAdvisorContext(
      browser,
      rawShareUrl,
    );
    try {
      await expect(advisorPage.getByText(`Invited reviewer: ${advisorName}`)).toBeVisible({
        timeout: 30_000,
      });

      const feedbackText = `Add second witness signature (${unique}).`;
      await advisorPage.getByLabel("Feedback comment").fill(feedbackText);
      await advisorPage.getByRole("button", { name: "Post feedback" }).click();
      await expect(advisorPage.getByRole("listitem").filter({ hasText: feedbackText })).toBeVisible(
        { timeout: 20_000 },
      );
    } finally {
      await advisorCtx.close();
    }

    // Owner sees comment, resolves it, and revokes the link
    await page.reload();
    const reviewCard = page.getByRole("article").filter({ hasText: advisorName });
    await expect(reviewCard.getByText(`Add second witness signature (${unique}).`)).toBeVisible({
      timeout: 30_000,
    });
    await reviewCard.getByRole("button", { name: "Resolve" }).click();
    await expect(reviewCard.getByRole("button", { name: "Reopen" })).toBeVisible({
      timeout: 20_000,
    });
    await reviewCard.getByRole("button", { name: "Revoke" }).click();
    await expect(reviewCard.getByText("Revoked", { exact: true })).toBeVisible({
      timeout: 20_000,
    });

    // Opening revoked link fails closed
    const { context: revokedCtx, page: revokedPage } = await openAdvisorContext(
      browser,
      rawShareUrl,
    );
    try {
      await expect(revokedPage.getByText("Advisor review link unavailable")).toBeVisible({
        timeout: 20_000,
      });
    } finally {
      await revokedCtx.close();
    }
  });

  test("zero-knowledge file encrypts on upload, refuses bad passphrases, and decrypts in browser", async ({
    page,
  }) => {
    const plainName = `zk-note-${unique}.txt`;
    const encryptedName = `zk-note-${unique}.zk.txt`;
    const secretPayload = `Top secret vault note ${unique}`;
    const passphrase = "CorrectHorseBattery!99";

    await page.goto("/documents");
    await expect(page.getByRole("heading", { name: "Document vault" })).toBeVisible({
      timeout: 30_000,
    });

    await page.getByRole("button", { name: "Upload", exact: true }).click();
    const uploadDialog = page.getByRole("dialog");
    await uploadDialog.locator('input[type="file"]').setInputFiles({
      name: plainName,
      mimeType: "text/plain",
      buffer: Buffer.from(secretPayload, "utf8"),
    });

    await uploadDialog.getByRole("switch").click();
    await uploadDialog.getByLabel(/Encryption passphrase/).fill(passphrase);
    await uploadDialog.getByLabel("Confirm passphrase").fill(passphrase);
    await uploadDialog.getByRole("button", { name: "Upload", exact: true }).click();

    await expect(uploadDialog.getByText("Stored privately", { exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await uploadDialog.getByRole("button", { name: "Close" }).first().click();
    await expect(uploadDialog).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText(encryptedName)).toBeVisible({ timeout: 30_000 });
    await dismissToasts(page);

    // Open row actions — ZK files show Decrypt & download (never Open in AI viewer)
    await page.getByRole("button", { name: `Actions for ${encryptedName}` }).click();
    await expect(page.getByRole("menuitem", { name: "Open in AI viewer" })).toHaveCount(0);
    await page.getByRole("menuitem", { name: /Decrypt & download/ }).click();

    const decryptDialog = page.getByRole("dialog");
    await decryptDialog.getByLabel("Decryption passphrase").fill("wrong-passphrase");
    await decryptDialog.getByRole("button", { name: /Decrypt & download/ }).click();
    await expect(
      decryptDialog.getByText("Incorrect passphrase or corrupted encrypted file."),
    ).toBeVisible({
      timeout: 20_000,
    });

    const downloadPromise = page.waitForEvent("download");
    await decryptDialog.getByLabel("Decryption passphrase").fill(passphrase);
    await decryptDialog.getByRole("button", { name: /Decrypt & download/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(plainName);
    const decryptedPath = await download.path();
    expect(decryptedPath).toBeTruthy();
    expect(await readFile(decryptedPath!, "utf8")).toBe(secretPayload);

    // Clean up uploaded document
    await page.getByRole("button", { name: `Actions for ${encryptedName}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog");
    await deleteDialog.getByRole("button", { name: "Delete document" }).click();
    await expect(page.getByText(encryptedName)).toHaveCount(0, { timeout: 30_000 });
  });

  test("settings backup reminder channels and video recorder dialog render", async ({ page }) => {
    await page.goto("/settings?tab=notifications");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Backup reminder channels (DMS & Emergency)")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel("Backup HTTPS webhook URL").fill("https://hooks.example.com/e2e-backup");
    await page.getByRole("button", { name: "Save reminder channels" }).click();
    await page.goto("/settings?tab=notifications");
    await expect(page.getByLabel("Backup HTTPS webhook URL")).toHaveValue(
      "https://hooks.example.com/e2e-backup",
      { timeout: 30_000 },
    );

    await page.goto("/video-legacy");
    await expect(page.getByRole("heading", { name: "Video legacy" })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: "Record video" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("copilot voice and actions confirms, edits, and saves a beneficiary cleanly", async ({
    page,
  }) => {
    const voiceHeirName = `Voice Heir ${unique}`;
    const voiceHeirEmail = `voice-heir-${unique}@example.com`;

    await page.route("**/api/v1/ai/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { configured: true, provider: "gemini", fallback: null, fallbacks: [] },
        }),
      });
    });

    await page.route("**/api/v1/ai/assistant/command", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            kind: "create_beneficiary",
            reply: "Confirm the beneficiary details below before saving.",
            actionSummary: `Add beneficiary ${voiceHeirName}`,
            navigateRoute: null,
            navigateLabel: "",
            willDraft: null,
            beneficiary: {
              name: voiceHeirName,
              relationship: "Spouse",
              email: "",
              phone: "",
              notes: "Added via copilot command",
            },
            asset: null,
            missingFields: ["Email address"],
            quickChips: [],
            provider: "gemini",
            model: "gemini-2.5-flash",
          },
        }),
      });
    });

    await page.goto("/ai?mode=actions");
    await expect(page.getByRole("tab", { name: "Voice & Actions" })).toHaveAttribute(
      "aria-selected",
      "true",
      { timeout: 30_000 },
    );

    const box = page.getByRole("textbox", { name: "Message" });
    await box.fill(`Add my spouse ${voiceHeirName} as beneficiary`);
    await page.getByRole("button", { name: "Send", exact: true }).click();

    await expect(page.getByText(`Add beneficiary ${voiceHeirName}`)).toBeVisible({
      timeout: 20_000,
    });

    await page.getByPlaceholder("name@example.com").fill(voiceHeirEmail);
    await page.getByRole("button", { name: "Confirm & Add Beneficiary" }).click();

    await expect(page.getByText(`Beneficiary added: ${voiceHeirName}`)).toBeVisible({
      timeout: 30_000,
    });
    await dismissToasts(page);

    await page.getByRole("button", { name: /Open Beneficiaries/ }).click();
    await expect(page).toHaveURL(/\/beneficiaries/, { timeout: 30_000 });
    await expect(page.getByRole("table").locator("tr", { hasText: voiceHeirName })).toBeVisible({
      timeout: 30_000,
    });

    // Clean up test beneficiary
    await page.getByRole("button", { name: `Actions for ${voiceHeirName}` }).click();
    await page.getByRole("menuitem", { name: "Remove" }).click();
    const confirmDialog = page.getByRole("dialog");
    await confirmDialog.getByRole("checkbox").check();
    await confirmDialog.getByRole("button", { name: "Remove beneficiary" }).click();
    await expect(confirmDialog).toBeHidden({ timeout: 30_000 });
  });

  test("global floating voice copilot works from dashboard and navigates cleanly", async ({
    page,
  }) => {
    await page.route("**/api/v1/ai/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { configured: true, provider: "gemini", fallback: null, fallbacks: [] },
        }),
      });
    });

    await page.route("**/api/v1/ai/assistant/command", async (route) => {
      const payload = route.request().postDataJSON() as { currentPath?: string };
      expect(payload.currentPath).toBe("/dashboard");
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            kind: "navigate",
            reply: "Click below to jump directly to AI Will Studio.",
            actionSummary: "",
            navigateRoute: "/ai/will-generator",
            navigateLabel: "Open AI Will Studio",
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
          },
        }),
      });
    });

    // Verify mobile header Mic trigger & bottom-sheet mode
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");
    const mobileTrigger = page.getByRole("button", { name: "Open Voice Copilot" });
    await expect(mobileTrigger).toBeVisible({ timeout: 30_000 });
    await mobileTrigger.click();
    const copilotDialog = page.getByRole("dialog", { name: "Global Voice Copilot" });
    await expect(copilotDialog).toBeVisible();
    await copilotDialog.getByRole("button", { name: "Close Voice Copilot" }).click();
    await expect(copilotDialog).toBeHidden();

    // Switch to desktop floating button, send page-aware command, and navigate
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Open Voice Copilot" }).click();
    await expect(copilotDialog).toBeVisible();

    await copilotDialog.getByRole("textbox", { name: "Message" }).fill("Open Will Studio");
    await copilotDialog.getByRole("button", { name: "Send", exact: true }).click();

    await expect(
      copilotDialog.getByText("Click below to jump directly to AI Will Studio."),
    ).toBeVisible({ timeout: 20_000 });

    await copilotDialog.getByRole("button", { name: "Open AI Will Studio" }).click();
    await expect(copilotDialog).toBeHidden();
    await expect(page).toHaveURL(/\/ai\/will-generator/, { timeout: 30_000 });
  });

  test("Phase 3 copilot downloads formatted Legacy Plan PDF end-to-end", async ({ page }) => {
    await page.route("**/api/v1/ai/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: { configured: true, provider: "gemini", fallback: null, fallbacks: [] },
        }),
      });
    });

    await page.route("**/api/v1/ai/assistant/command", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            kind: "will_action",
            reply: "Click below to download your Legacy Plan PDF.",
            actionSummary: "Download formatted Legacy Plan PDF",
            navigateRoute: null,
            navigateLabel: "",
            willDraft: null,
            willAction: {
              action: "export_plan_pdf",
              draftHint: "",
              instructions: "",
              jurisdiction: "",
              acknowledgeIncomplete: false,
            },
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
          },
        }),
      });
    });

    await page.goto("/ai?mode=actions");
    await page.getByRole("textbox", { name: "Message" }).fill("Download my Legacy Plan PDF");
    await page.getByRole("button", { name: "Send", exact: true }).click();

    await expect(page.getByText("Download formatted Legacy Plan PDF")).toBeVisible({
      timeout: 20_000,
    });
    const runBtn = page.getByRole("button", { name: "Confirm & Run Will Action" });
    await expect(runBtn).toBeEnabled({ timeout: 20_000 });

    const [download] = await Promise.all([page.waitForEvent("download"), runBtn.click()]);
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    await expect(page.getByText("Downloaded formatted Legacy Plan PDF")).toBeVisible({
      timeout: 20_000,
    });
  });
});

test.describe("AI Will Studio live @ai-provider", () => {
  test.skip(
    !configured,
    "Clerk development keys are not configured — see docs/DEPLOYMENT.md § Clerk.",
  );

  test("generates an encrypted draft and exports PDF @ai-provider", async ({ page }) => {
    test.setTimeout(300_000);
    await signInAndSettle(page, E2E_USERS.willStudioAi);

    await page.goto("/ai/will-generator");
    await expect(page.getByRole("heading", { name: "AI Will Studio" })).toBeVisible({
      timeout: 30_000,
    });

    await page.getByLabel("Jurisdiction (optional)").fill("Maharashtra, India");
    await page
      .getByLabel("Your wishes in plain language")
      .fill(
        "Appoint my spouse as primary beneficiary for residential property and divide mutual funds equally between both children.",
      );
    await page.getByRole("button", { name: "Generate AI draft" }).click();

    await expect(page.getByLabel("Document title")).toBeVisible({ timeout: 120_000 });

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export PDF" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const pdfPath = await download.path();
    expect(pdfPath).toBeTruthy();
    const pdfBytes = await readFile(pdfPath!);
    expect(pdfBytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });
});
