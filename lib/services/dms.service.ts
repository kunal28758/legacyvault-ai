import "server-only";

import { ApiError } from "@/lib/api/errors";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { assertEnrolledMfa, fetchClerkMfaSnapshot, type ClerkMfaSnapshot } from "@/lib/auth/mfa";
import { assertAccountActive } from "@/lib/auth/require-user";
import { createServiceClient, createUserClient } from "@/lib/db/server";
import * as dmsRepository from "@/lib/repositories/dms.repository";
import * as notificationRepository from "@/lib/repositories/notification.repository";
import type { DeadManSwitch } from "@/lib/types/dms";
import type { DmsConfigureBody } from "@/lib/validators/dms.validators";

/**
 * Dead Man's Switch (FR-I001–I012).
 *
 * The service never computes a state. Every transition is a guarded function
 * that validates the move, writes the event row and audits itself, so the
 * switch cannot be advanced or recovered from the browser — only asked to.
 */
export async function getSwitch(user: AppUser): Promise<DeadManSwitch | null> {
  const db = await createUserClient();
  const row = await dmsRepository.findForUser(db, user.id);
  if (!row) return null;

  const [contacts, events, unavailable, issued, warnings] = await Promise.all([
    dmsRepository.listContacts(db, user.id, row.id),
    dmsRepository.listEvents(db, row.id),
    dmsRepository.countUnavailable(db, user.id, dmsRepository.asScope(row.release_scope)),
    dmsRepository.listReleaseAccess(db, row.id),
    // Only once warnings exist: nothing is fetched for a switch on schedule.
    row.status === "ACTIVE" || row.status === "INACTIVE" || row.status === "PAUSED"
      ? Promise.resolve([])
      : notificationRepository.listReleaseWarnings(
          db,
          user.id,
          row.id,
          row.last_check_in_at ?? row.created_at,
        ),
  ]);
  const names = new Map(
    contacts.map((contact) => [contact.beneficiaryId, contact.beneficiaryName]),
  );
  const releaseAccess = issued.map((link) => ({
    ...link,
    beneficiaryName: names.get(link.beneficiaryId) ?? "Former contact",
  }));
  const latest = warnings[0];
  return dmsRepository.toDeadManSwitch(
    row,
    contacts,
    events,
    releaseAccess,
    unavailable,
    latest
      ? { type: latest.type, status: latest.delivery_status, createdAt: latest.created_at }
      : null,
  );
}

export async function configure(
  user: AppUser,
  body: DmsConfigureBody,
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot },
): Promise<DeadManSwitch> {
  assertAccountActive(user);
  await assertEnrolledMfa(user, options?.mfaSnapshot);
  // dms_configure_as_user() is service_role-only (0020): MFA, reverification,
  // grace-period and rate-limit checks run above before binding user.id.
  const serviceDb = createServiceClient();
  const { error } = await serviceDb.rpc("dms_configure_as_user", {
    p_user_id: user.id,
    p_config: {
      inactivityPeriodDays: body.inactivityPeriodDays,
      checkInFrequencyDays: body.checkInFrequencyDays,
      escalationDelayHours: body.escalationDelayHours,
      escalationRules: body.escalationRules,
    } as never,
    p_contact_beneficiary_ids: body.contactBeneficiaryIds,
    p_release_scope: body.releaseScope as never,
    p_corr: correlationId,
  });
  if (error) throw error;

  const result = await getSwitch(user);
  if (!result) throw ApiError.internal(new Error("switch missing after configure"));
  return result;
}

async function call(
  user: AppUser,
  fn: "dms_check_in" | "dms_pause" | "dms_resume" | "dms_disable" | "dms_cancel_escalation",
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot; requireMfa?: boolean },
): Promise<DeadManSwitch | null> {
  assertAccountActive(user);
  if (options?.requireMfa) {
    await assertEnrolledMfa(user, options.mfaSnapshot);
  } else if (!options?.mfaSnapshot) {
    // Even proof-of-life check-ins fail closed if the identity provider cannot be checked.
    await fetchClerkMfaSnapshot(user);
  }
  const serviceDb = createServiceClient();
  const { error } = await serviceDb.rpc(`${fn}_as_user`, {
    p_user_id: user.id,
    p_corr: correlationId,
  });
  if (error) throw error;
  return getSwitch(user);
}

/** FR-I003: enforces fresh factor-2 when MFA is enrolled; fails closed on provider outage. */
export const checkIn = (
  user: AppUser,
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot },
) => call(user, "dms_check_in", correlationId, { ...options, requireMfa: false });

export const pause = (
  user: AppUser,
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot },
) => call(user, "dms_pause", correlationId, { ...options, requireMfa: true });

export const resume = (
  user: AppUser,
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot },
) => call(user, "dms_resume", correlationId, { ...options, requireMfa: true });

export const disable = (
  user: AppUser,
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot },
) => call(user, "dms_disable", correlationId, { ...options, requireMfa: true });

/** Recovery at any escalation stage, including after release (FR-I007). */
export const cancelEscalation = (
  user: AppUser,
  correlationId: string,
  options?: { mfaSnapshot?: ClerkMfaSnapshot },
) => call(user, "dms_cancel_escalation", correlationId, { ...options, requireMfa: true });
