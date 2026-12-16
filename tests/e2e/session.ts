import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";
import { expect, type Page } from "@playwright/test";

import { nextFreshTotpCode } from "./totp-helper";

const CLERK_API = "https://api.clerk.com/v1";

async function createSignInTicketForEmail(email: string): Promise<string> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new Error("CLERK_SECRET_KEY required for MFA E2E sign-in");
  const headers = {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };
  const usersRes = await fetch(
    `${CLERK_API}/users?email_address=${encodeURIComponent(email)}&limit=1`,
    { headers },
  );
  if (!usersRes.ok) throw new Error(`Clerk users lookup failed (${usersRes.status})`);
  const users = (await usersRes.json()) as Array<{ id: string }>;
  const userId = users[0]?.id;
  if (!userId) throw new Error(`No user found with email: ${email}`);

  const tokenRes = await fetch(`${CLERK_API}/sign_in_tokens`, {
    method: "POST",
    headers,
    body: JSON.stringify({ user_id: userId, expires_in_seconds: 300 }),
  });
  if (!tokenRes.ok) throw new Error(`Clerk sign_in_token failed (${tokenRes.status})`);
  const tokenJson = (await tokenRes.json()) as { token: string };
  return tokenJson.token;
}

/**
 * Signs a journey in and gets it past first run. When `totpSecret` is supplied
 * (for accounts with Clerk 2FA enabled), completes the second TOTP factor cleanly
 * via Clerk JS `attemptSecondFactor`.
 */
export async function signInAndSettle(
  page: Page,
  email: string,
  totpSecret?: string | null,
): Promise<void> {
  await page.goto("/sign-in");
  if (!totpSecret) {
    await clerk.signIn({ page, emailAddress: email });
  } else {
    await setupClerkTestingToken({ context: page.context() });
    await clerk.loaded({ page });
    const ticket = await createSignInTicketForEmail(email);
    const totpCode = await nextFreshTotpCode(totpSecret);
    await page.evaluate(
      async ({ ticket, code }) => {
        const w = window as unknown as {
          Clerk: {
            client: {
              signIn: {
                create: (p: { strategy: string; ticket: string }) => Promise<{
                  status: string;
                  createdSessionId: string | null;
                }>;
                attemptSecondFactor: (p: { strategy: string; code: string }) => Promise<{
                  status: string;
                  createdSessionId: string | null;
                }>;
              };
            };
            setActive: (p: { session: string | null }) => Promise<void>;
          };
        };
        const si = w.Clerk.client.signIn;
        const first = await si.create({ strategy: "ticket", ticket });
        if (first.status === "complete") {
          await w.Clerk.setActive({ session: first.createdSessionId });
          return;
        }
        if (first.status === "needs_second_factor") {
          const second = await si.attemptSecondFactor({ strategy: "totp", code });
          if (second.status === "complete") {
            await w.Clerk.setActive({ session: second.createdSessionId });
            return;
          }
          throw new Error(`Unexpected second factor status: ${second.status}`);
        }
        throw new Error(`Unexpected sign-in status: ${first.status}`);
      },
      { ticket, code: totpCode },
    );
    await page.waitForFunction(() =>
      Boolean((window as unknown as { Clerk?: { user?: unknown } }).Clerk?.user),
    );
  }
  // Clerk navigates on its own after a successful sign-in; starting our own
  // navigation on top of that one aborts it.
  await page.waitForLoadState("domcontentloaded");

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).pathname === "/onboarding") {
    // A click that lands before the form hydrates does nothing, so retry it
    // until the navigation happens (completing onboarding is idempotent).
    await expect(async () => {
      if (new URL(page.url()).pathname === "/onboarding") {
        await page.getByRole("button", { name: "Skip for now" }).click();
      }
      await page.waitForURL("**/dashboard", { timeout: 15_000 });
    }).toPass({ timeout: 90_000 });
  }
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
}
