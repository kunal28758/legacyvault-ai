import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";

const CLERK_API = "https://api.clerk.com/v1";
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

const lastUsedSlot = new Map<string, number>();

/** Computes a live 6-digit RFC 6238 SHA-1 TOTP code for a Base32 authenticator secret. */
export function generateTotpCode(base32Secret: string, nowMs = Date.now()): string {
  const key = decodeBase32(base32Secret);
  const counter = BigInt(Math.floor(nowMs / 1000 / 30));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(counter);
  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const bin =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

/**
 * Waits for a fresh, un-replayed 30-second TOTP window away from the boundary so
 * Clerk's RFC 6238 single-use code check never rejects a code across sequential tests.
 */
export async function nextFreshTotpCode(base32Secret: string): Promise<string> {
  const now = Date.now();
  const currentSlot = Math.floor(now / 30_000);
  const prevSlot = lastUsedSlot.get(base32Secret);
  const nearEdge = now % 30_000 >= 25_000;

  if ((prevSlot !== undefined && currentSlot <= prevSlot) || nearEdge) {
    const targetSlot = Math.max(currentSlot, prevSlot ?? currentSlot) + 1;
    const waitMs = targetSlot * 30_000 - now + 600;
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
  }

  const freshNow = Date.now();
  const freshSlot = Math.floor(freshNow / 30_000);
  lastUsedSlot.set(base32Secret, freshSlot);
  return generateTotpCode(base32Secret, freshNow);
}

/**
 * Clears MFA factors ONLY on synthetic `+clerk_test@example.com` E2E test
 * users so repeated test runs always start from a clean known state.
 */
export async function resetClerkTestUserMfa(email: string): Promise<void> {
  if (!email.includes("+clerk_test@")) {
    throw new Error(`Refusing to reset MFA on non-test account: ${email}`);
  }
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return;
  const headers = {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };
  const foundRes = await fetch(
    `${CLERK_API}/users?email_address=${encodeURIComponent(email)}&limit=1`,
    { headers },
  );
  if (!foundRes.ok) return;
  const users = (await foundRes.json()) as Array<{ id: string }>;
  const clerkId = users[0]?.id;
  if (!clerkId) return;

  await fetch(`${CLERK_API}/users/${clerkId}/totp`, { method: "DELETE", headers });
  await fetch(`${CLERK_API}/users/${clerkId}/backup_codes`, { method: "DELETE", headers });
}

/** Enrolls real Clerk TOTP via Settings UI and returns the active Base32 secret. */
export async function enrollTotpViaSettingsUi(
  page: Page,
  options: { skipGoto?: boolean } = {},
): Promise<string> {
  if (!options.skipGoto) {
    await page.goto("/settings?tab=security", { waitUntil: "domcontentloaded" });
  }
  const setupBtn = page.getByRole("button", { name: "Set up authenticator app here" });
  await expect(setupBtn).toBeVisible({ timeout: 30_000 });
  await setupBtn.click();

  const codeEl = page.locator("form code").first();
  await expect(codeEl).toBeVisible({ timeout: 15_000 });
  const formattedSecret = (await codeEl.textContent()) ?? "";
  const rawSecret = formattedSecret.replace(/\s+/g, "");
  if (!rawSecret) throw new Error("Missing TOTP secret in settings UI");

  const code = await nextFreshTotpCode(rawSecret);
  await page.locator("#totp-verify-code").fill(code);
  await page.getByRole("button", { name: "Verify & enable" }).click();

  await expect(page.getByText("Save your backup recovery codes now")).toBeVisible({
    timeout: 20_000,
  });
  return rawSecret;
}

/**
 * Clicks an action expecting a target API endpoint, handling Clerk's real
 * step-up reverification modal if `403 REVERIFICATION_REQUIRED` triggers.
 */
export async function runStepUpAction(
  page: Page,
  endpointSuffix: string,
  trigger: () => Promise<void>,
  totpSecret: string | null,
): Promise<number> {
  const finalResponsePromise = page.waitForResponse(
    (res) =>
      res.url().endsWith(endpointSuffix) &&
      res.request().method() === "POST" &&
      res.status() !== 403,
    { timeout: 120_000 },
  );

  const firstResponsePromise = page.waitForResponse(
    (res) => res.url().endsWith(endpointSuffix) && res.request().method() === "POST",
    { timeout: 30_000 },
  );

  await trigger();
  const first = await firstResponsePromise;

  if (first.status() === 403 && totpSecret) {
    // Handle multi-step Clerk reverification (factor-1 email test code `424242`
    // and/or factor-2 TOTP authenticator code) until verification finishes.
    const heading = page.getByText("Verification required").first();
    const appeared = await heading
      .waitFor({ state: "visible", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);

    if (appeared) {
      let resolved = false;
      void finalResponsePromise.then(
        () => {
          resolved = true;
        },
        () => undefined,
      );
      for (let step = 0; step < 4 && !resolved; step += 1) {
        const stillOpen = await heading.isVisible().catch(() => false);
        if (!stillOpen || resolved) break;

        // Allow Clerk UI transition between factor-1 and factor-2 screens to settle.
        await page.waitForTimeout(500);
        if (resolved || !(await heading.isVisible().catch(() => false))) break;

        const isEmailStep = await page
          .getByText(/sent to your email/i)
          .first()
          .isVisible()
          .catch(() => false);
        const code = isEmailStep ? "424242" : await nextFreshTotpCode(totpSecret);
        if (resolved || !(await heading.isVisible().catch(() => false))) break;

        const otpTarget = page
          .locator(
            '.cl-otpCodeFieldInputs, .cl-otpCodeField, input[autocomplete="one-time-code"], .cl-otpCodeFieldInput',
          )
          .last();
        const inputVisible = await otpTarget
          .waitFor({ state: "visible", timeout: 8_000 })
          .then(() => true)
          .catch(() => false);
        if (!inputVisible || resolved || !(await heading.isVisible().catch(() => false))) break;

        await otpTarget.click({ force: true, timeout: 5_000 }).catch(() => undefined);
        if (resolved || !(await heading.isVisible().catch(() => false))) break;
        await page.keyboard.type(code, { delay: 40 });

        await Promise.race([
          page.waitForTimeout(1_500),
          finalResponsePromise.catch(() => undefined),
        ]);
        if (resolved || !(await heading.isVisible().catch(() => false))) break;

        const stillSameStep = await page
          .getByText(isEmailStep ? /sent to your email/i : /authenticator app/i)
          .first()
          .isVisible()
          .catch(() => false);
        if (stillSameStep) {
          const continueBtn = page.getByRole("button", { name: /Continue/i }).first();
          if (await continueBtn.isVisible().catch(() => false)) {
            await continueBtn.click({ timeout: 5_000 }).catch(() => undefined);
          }
          await Promise.race([
            page.waitForTimeout(1_000),
            finalResponsePromise.catch(() => undefined),
          ]);
        }
      }
    }
  }

  const finalRes = first.status() !== 403 ? first : await finalResponsePromise;
  return finalRes.status();
}
