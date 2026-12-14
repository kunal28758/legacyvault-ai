import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { AppUser } from "@/lib/auth/ensure-app-user";
import type { TypedSupabaseClient } from "@/lib/db/server";
import * as advisorService from "@/lib/services/advisor.service";

import {
  createServiceScopedClient,
  createUserScopedClient,
  isLocalStackAvailable,
} from "../helpers/db";

const SUBJECT_A = "user_advisor_alice";
const SUBJECT_B = "user_advisor_bob";

const available = await isLocalStackAvailable();
let aliceId: string;
let bobId: string;
let aliceDb: TypedSupabaseClient;
let bobDb: TypedSupabaseClient;
let service: TypedSupabaseClient;

let currentUserClient: TypedSupabaseClient;

vi.mock("@/lib/db/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/db/server")>("@/lib/db/server");
  return {
    ...actual,
    createUserClient: async () => currentUserClient,
  };
});

function appUser(id: string, subject: string, email: string, name: string): AppUser {
  return {
    id,
    clerkUserId: subject,
    email,
    name,
    role: "USER",
    mfaEnabled: false,
    emailVerified: true,
    onboardingCompletedAt: new Date().toISOString(),
    deletionRequestedAt: null,
  };
}

beforeAll(async () => {
  if (!available) return;
  process.env.ACCESS_COOKIE_KEY ??= Buffer.from(new Uint8Array(32).fill(5)).toString("base64");
  process.env.APP_URL ??= "http://127.0.0.1:3000";

  service = createServiceScopedClient() as unknown as TypedSupabaseClient;
  await service.from("users").delete().in("clerk_user_id", [SUBJECT_A, SUBJECT_B]);
  const { data, error } = await service
    .from("users")
    .insert([
      { clerk_user_id: SUBJECT_A, email: "alice.advisor@example.com", name: "Alice Owner" },
      { clerk_user_id: SUBJECT_B, email: "bob.advisor@example.com", name: "Bob Owner" },
    ])
    .select("id, clerk_user_id");
  if (error) throw error;

  aliceId = data.find((r) => r.clerk_user_id === SUBJECT_A)!.id;
  bobId = data.find((r) => r.clerk_user_id === SUBJECT_B)!.id;
  aliceDb = (await createUserScopedClient(SUBJECT_A)) as unknown as TypedSupabaseClient;
  bobDb = (await createUserScopedClient(SUBJECT_B)) as unknown as TypedSupabaseClient;
}, 60_000);

beforeEach(async () => {
  if (!available) return;
  await service.from("advisor_comments").delete().in("user_id", [aliceId, bobId]);
  await service.from("advisor_reviews").delete().in("user_id", [aliceId, bobId]);
});

describe.skipIf(!available)("advisor review migration 0016 + service", () => {
  it("enforces RLS isolation, protects token_hash, allows portal comments, and stops access on revoke", async () => {
    const aliceUser = appUser(aliceId, SUBJECT_A, "alice.advisor@example.com", "Alice Owner");
    const bobUser = appUser(bobId, SUBJECT_B, "bob.advisor@example.com", "Bob Owner");

    currentUserClient = aliceDb;
    const created = await advisorService.createReviewInvite(
      aliceUser,
      {
        advisorName: "Adv. Priya",
        advisorEmail: "priya@law.example",
        advisorRole: "LEGAL_ADVISOR",
        expiresInDays: 14,
      },
      "corr-adv-1",
    );

    expect(created.shareUrl).toContain("/advisor#t=");
    const plaintext = created.shareUrl.split("#t=")[1]!;

    // Column grant: authenticated user cannot select token_hash directly.
    const { error: hashErr } = await aliceDb.from("advisor_reviews").select("token_hash").limit(1);
    expect(hashErr).not.toBeNull();

    // RLS: Bob cannot see or revoke Alice's review.
    currentUserClient = bobDb;
    const bobList = await advisorService.listReviews(bobUser);
    expect(bobList.items).toHaveLength(0);
    await expect(
      advisorService.revokeReviewInvite(bobUser, created.review.id, "corr-adv-bob"),
    ).rejects.toThrow();

    // Public portal exchange + read + comment.
    const exchanged = await advisorService.exchangeAdvisorToken(plaintext, "corr-adv-2");
    const portal = await advisorService.getAdvisorPortalView(exchanged.cookieValue);
    expect(portal.review.advisorName).toBe("Adv. Priya");
    expect(portal.review.ownerName).toBe("Alice Owner");

    const comment = await advisorService.postAdvisorComment(
      exchanged.cookieValue,
      { sectionKey: "beneficiaries", body: "Add alternate beneficiary details." },
      "corr-adv-3",
    );
    expect(comment.resolved).toBe(false);

    // Owner sees comment and resolves it.
    currentUserClient = aliceDb;
    const resolved = await advisorService.resolveComment(aliceUser, comment.id, true, "corr-adv-4");
    expect(resolved.resolved).toBe(true);

    // Revoking immediately closes the advisor cookie session.
    await advisorService.revokeReviewInvite(aliceUser, created.review.id, "corr-adv-5");
    await expect(advisorService.getAdvisorPortalView(exchanged.cookieValue)).rejects.toThrow();
  });
});
