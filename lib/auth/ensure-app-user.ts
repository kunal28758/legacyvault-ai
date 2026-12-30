import "server-only";

import { auth, currentUser } from "@clerk/nextjs/server";
import type { User as ClerkUser } from "@clerk/nextjs/server";

import { createServiceClient } from "@/lib/db/server";
import { logger } from "@/lib/observability/logger";
import type { Database } from "@/lib/types/database";

/**
 * Clerk identity → `public.users` synchronisation (task T036, ADR-003).
 *
 * Clerk owns credentials, MFA and sessions; this table owns the profile, the
 * preferences and — critically — the **role**, which is the source of truth for
 * authorization (constitution III, FR-P012).
 *
 * The webhook (T198) is the primary sync path. This function is the idempotent
 * fallback for the race where a user's first authenticated request arrives
 * before the webhook does, and it is deliberately the only place that writes
 * mirrored Clerk fields. It uses the service client because the row may not
 * exist yet, so no RLS policy could match it — the Clerk subject is taken from
 * the verified session, never from client input.
 */
export type AppUserRow = Pick<
  Database["public"]["Tables"]["users"]["Row"],
  | "id"
  | "clerk_user_id"
  | "email"
  | "email_verified"
  | "name"
  | "mfa_enabled"
  | "role"
  | "onboarding_completed_at"
  | "deletion_requested_at"
  | "clerk_synced_at"
  | "updated_at"
  | "deleted_at"
>;

const APP_USER_COLUMNS =
  "id, clerk_user_id, email, email_verified, name, mfa_enabled, role, onboarding_completed_at, deletion_requested_at, clerk_synced_at, updated_at, deleted_at";

export interface AppUser {
  id: string;
  clerkUserId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  mfaEnabled: boolean;
  role: Database["public"]["Enums"]["user_role"];
  onboardingCompletedAt: string | null;
  deletionRequestedAt: string | null;
}

export interface ClerkIdentity {
  clerkUserId: string;
  email: string;
  name: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
}

export function toAppUser(row: AppUserRow): AppUser {
  return {
    id: row.id,
    clerkUserId: row.clerk_user_id,
    email: row.email,
    emailVerified: row.email_verified,
    name: row.name,
    mfaEnabled: row.mfa_enabled,
    role: row.role,
    onboardingCompletedAt: row.onboarding_completed_at,
    deletionRequestedAt: row.deletion_requested_at,
  };
}

/** Normalises a Clerk user object (session or webhook payload) into our mirror fields. */
export function identityFromClerkUser(user: ClerkUser): ClerkIdentity {
  const primary =
    user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId) ??
    user.emailAddresses[0];

  return {
    clerkUserId: user.id,
    email: (primary?.emailAddress ?? "").toLowerCase(),
    name:
      user.fullName ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.username ||
      primary?.emailAddress ||
      "Account",
    emailVerified: primary?.verification?.status === "verified",
    mfaEnabled: Boolean(user.twoFactorEnabled),
  };
}

/**
 * Upserts the application row for a Clerk identity and returns it.
 *
 * Mirrored fields are refreshed on every call so a Clerk-side change (verified
 * email, enabled MFA, new display name) converges even if a webhook was missed.
 * `role` is never written here — promotion is an admin-only operation.
 */
export async function ensureAppUser(
  identity: ClerkIdentity,
  preloaded?: AppUserRow | null,
): Promise<AppUser> {
  if (!identity.clerkUserId) throw new Error("ensureAppUser requires a Clerk subject");
  if (!identity.email) throw new Error("ensureAppUser requires an email address");

  const db = createServiceClient();

  let existing = preloaded;
  if (existing === undefined) {
    const { data, error: selectError } = await db
      .from("users")
      .select(APP_USER_COLUMNS)
      .eq("clerk_user_id", identity.clerkUserId)
      .maybeSingle();
    if (selectError) throw selectError;
    existing = data;
  }

  const mirrored = {
    email: identity.email,
    email_verified: identity.emailVerified,
    name: identity.name,
    mfa_enabled: identity.mfaEnabled,
    clerk_synced_at: new Date().toISOString(),
  };

  if (existing) {
    const unchanged =
      existing.email === mirrored.email &&
      existing.email_verified === mirrored.email_verified &&
      existing.name === mirrored.name &&
      existing.mfa_enabled === mirrored.mfa_enabled;

    if (unchanged && existing.clerk_synced_at) {
      const { error: touchError } = await db
        .from("users")
        .update({ clerk_synced_at: mirrored.clerk_synced_at })
        .eq("id", existing.id);
      if (touchError)
        logger.warn({ err: touchError, userId: existing.id }, "clerk_synced_at update skipped");
      return toAppUser(existing);
    }

    const { data: updated, error: updateError } = await db
      .from("users")
      .update(mirrored)
      .eq("id", existing.id)
      .select(APP_USER_COLUMNS)
      .single();
    if (updateError) throw updateError;
    return toAppUser(updated);
  }

  const { data: inserted, error: insertError } = await db
    .from("users")
    .insert({ clerk_user_id: identity.clerkUserId, ...mirrored })
    .select(APP_USER_COLUMNS)
    .single();

  if (insertError) {
    // A concurrent request (or the webhook) may have created the row first.
    if (insertError.code === "23505") {
      const { data: raced, error: reselectError } = await db
        .from("users")
        .select(APP_USER_COLUMNS)
        .eq("clerk_user_id", identity.clerkUserId)
        .single();
      if (reselectError) throw reselectError;
      return toAppUser(raced);
    }
    throw insertError;
  }

  logger.info({ userId: inserted.id }, "application user provisioned for Clerk identity");
  return toAppUser(inserted);
}

/** Reads the current Clerk session user and syncs it. Returns null when signed out. */
/** How long the mirrored Clerk fields may go without being re-read. */
const MIRROR_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The application user behind the current session.
 *
 * The session subject is enough to find an existing row, so Clerk's Backend API
 * is kept **off the hot path**: it used to be called on every authenticated
 * request, which meant one provider hiccup answered every in-flight request
 * with a 500 at the same moment. Clerk is now consulted only when there is no
 * row yet, or when the mirrored fields are a day old — and if that call fails
 * while a row already exists, the row wins.
 *
 * Convergence is unaffected: the webhook (T198) remains the primary sync path
 * and this is still its fallback.
 *
 * `force` skips the freshness short-circuit and always re-reads Clerk — used
 * right after the user changes a security factor (MFA, password) in Clerk's own
 * UI, so the mirror the dashboard and security scores read reflects it at once
 * rather than on the next webhook or 24-hour refresh.
 */
export async function ensureAppUserFromSession(
  options: { force?: boolean } = {},
): Promise<AppUser | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const db = createServiceClient();
  const { data: existing, error } = await db
    .from("users")
    .select(APP_USER_COLUMNS)
    .eq("clerk_user_id", userId)
    .maybeSingle();
  if (error) throw error;

  // A deleted account has no application user, even while its hard delete is
  // still running and a session token issued before it is still valid.
  if (existing?.deleted_at) return null;

  if (
    !options.force &&
    existing &&
    Date.now() - Date.parse(existing.clerk_synced_at ?? existing.updated_at) < MIRROR_MAX_AGE_MS
  ) {
    return toAppUser(existing);
  }

  let user: ClerkUser | null = null;
  try {
    user = await currentUser();
  } catch (cause) {
    if (existing) {
      // A stale mirror is worth far more than a failed request.
      logger.warn({ err: cause }, "clerk unavailable; serving the stored profile");
      return toAppUser(existing);
    }
    throw cause;
  }

  if (!user) return existing ? toAppUser(existing) : null;
  return ensureAppUser(identityFromClerkUser(user), existing);
}
