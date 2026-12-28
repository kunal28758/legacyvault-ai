// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runDmsScan } from "@/lib/jobs/handlers/dms-scan";
import {
  createServiceScopedClient,
  createUserScopedClient,
  hasLocalStackConfig,
} from "../helpers/db";

const hasStack = hasLocalStackConfig();

describe.skipIf(!hasStack)("DMS recovery hold & release safety guards (migration 0017)", () => {
  const service = createServiceScopedClient();
  const suffix = randomUUID().slice(0, 8);
  const clerkId = `clerk_recovery_safety_${suffix}`;
  const email = `recovery.safety.${suffix}@example.com`;
  let userId = "";
  let switchId = "";

  beforeAll(async () => {
    const { data: userRow, error: userErr } = await service
      .from("users")
      .insert({
        clerk_user_id: clerkId,
        email,
        name: "Recovery Safety Owner",
        email_verified: true,
      })
      .select("id")
      .single();
    if (userErr) throw userErr;
    userId = userRow.id;

    const asOwner = await createUserScopedClient(clerkId);
    const { data: ben, error: benErr } = await asOwner
      .from("beneficiaries")
      .insert({
        user_id: userId,
        name: "Trusted Contact",
        relationship: "Sibling",
        email: `ben.${suffix}@example.com`,
      })
      .select("id")
      .single();
    if (benErr) throw benErr;

    const { data: assetId, error: assetErr } = await asOwner.rpc("create_asset", {
      p_resource_type: "FINANCIAL_ASSET",
      p_plain: { name: "Emergency Savings", category: "BANK_ACCOUNT", currency: "INR" } as never,
    });
    if (assetErr) throw assetErr;

    const { data: swId, error: swErr } = await service.rpc("dms_configure_as_user", {
      p_user_id: userId,
      p_config: {
        inactivityPeriodDays: 30,
        checkInFrequencyDays: 7,
        escalationDelayHours: 24,
        escalationRules: { steps: 1 },
      } as never,
      p_contact_beneficiary_ids: [ben.id],
      p_release_scope: {
        documents: [],
        assets: [{ type: "FINANCIAL_ASSET", id: assetId as string }],
        videos: [],
        planSections: [],
      } as never,
    });
    if (swErr) throw swErr;
    switchId = swId as string;
  });

  afterAll(async () => {
    if (!userId) return;
    await service.from("access_tokens").delete().eq("owner_user_id", userId);
    await service.from("dead_man_switches").delete().eq("user_id", userId);
    await service.from("notifications").delete().eq("user_id", userId);
    await service.from("beneficiaries").delete().eq("user_id", userId);
    await service.from("financial_assets").delete().eq("user_id", userId);
    await service.from("users").delete().eq("id", userId);
  });

  it("forbids authenticated users from calling dms_apply_recovery_hold directly", async () => {
    const asOwner = await createUserScopedClient(clerkId);
    const { error } = await asOwner.rpc("dms_apply_recovery_hold", {
      p_user_id: userId,
      p_hours: 24,
    });
    expect(error).toBeTruthy();
    expect(error?.code).toBe("42501");
  });

  it("holds release during active recovery hold even with confirmed owner warning, and clears on verified recovery", async () => {
    // Move switch to ESCALATING step 1 and insert a DELIVERED owner warning notification.
    const t1 = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "ACTIVE",
      p_to: "REMINDER_SENT",
      p_event_type: "MISSED_CHECK_IN",
    });
    expect(t1.error).toBeNull();

    const t2 = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "REMINDER_SENT",
      p_to: "GRACE_PERIOD",
      p_event_type: "MISSED_CHECK_IN",
    });
    expect(t2.error).toBeNull();

    const t3 = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "GRACE_PERIOD",
      p_to: "ESCALATING",
      p_event_type: "ESCALATION_STEP",
      p_metadata: { currentEscalationStep: 1 } as never,
    });
    expect(t3.error).toBeNull();

    const { error: warnErr } = await service.from("notifications").insert({
      user_id: userId,
      type: "dms.escalating",
      title: "Warning",
      content: "Escalating",
      channel: "EMAIL",
      delivery_status: "DELIVERED",
      provider_message_id: "msg_delivered_1",
      metadata: { switchId },
    });
    expect(warnErr).toBeNull();

    // Apply bounded 48h protective recovery hold (1st hold).
    const hold1 = await service.rpc("dms_apply_recovery_hold", {
      p_user_id: userId,
      p_hours: 48,
      p_reason: "ADMIN_MFA_RESET",
    });
    expect(hold1.error).toBeNull();
    expect(hold1.data).toBeTruthy();

    // Attempt to advance to RELEASING — MUST return null and stay ESCALATING.
    const blocked = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "ESCALATING",
      p_to: "RELEASING",
      p_event_type: "ESCALATION_STEP",
    });
    expect(blocked.error).toBeNull();
    expect(blocked.data).toBeNull();

    const { data: heldRow } = await service
      .from("dead_man_switches")
      .select("status, recovery_hold_until, recovery_hold_count")
      .eq("id", switchId)
      .single();
    expect(heldRow?.status).toBe("ESCALATING");
    expect(heldRow?.recovery_hold_count).toBe(1);

    // Expiry alone must NOT release without due scan progression.
    await service
      .from("dead_man_switches")
      .update({
        recovery_hold_until: new Date(Date.now() - 60_000).toISOString(),
        next_check_in_at: new Date(Date.now() + 86_400_000).toISOString(),
      })
      .eq("id", switchId);
    await runDmsScan(service, new Date());
    const { data: afterExpiryNotDue } = await service
      .from("dead_man_switches")
      .select("status")
      .eq("id", switchId)
      .single();
    expect(afterExpiryNotDue?.status).toBe("ESCALATING");

    // Second hold works; third hold in same cycle is capped (`RECOVERY_HOLD_LIMIT_REACHED`).
    const hold2 = await service.rpc("dms_apply_recovery_hold", {
      p_user_id: userId,
      p_hours: 24,
      p_reason: "OWNER_LOCKOUT",
    });
    expect(hold2.error).toBeNull();

    const hold3 = await service.rpc("dms_apply_recovery_hold", {
      p_user_id: userId,
      p_hours: 24,
      p_reason: "ABUSE_ATTEMPT",
    });
    expect(hold3.error?.message).toContain("RECOVERY_HOLD_LIMIT_REACHED");

    // Direct authenticated calls must be rejected (migration 0020).
    const asOwner = await createUserScopedClient(clerkId);
    expect((await asOwner.rpc("dms_cancel_escalation", {})).error?.code).toBe("42501");

    const recovered = await service.rpc("dms_cancel_escalation_as_user", { p_user_id: userId });
    expect(recovered.error).toBeNull();

    const { data: clearedRow } = await service
      .from("dead_man_switches")
      .select("status, recovery_hold_until, recovery_hold_reason, recovery_hold_count")
      .eq("id", switchId)
      .single();
    expect(clearedRow).toEqual({
      status: "ACTIVE",
      recovery_hold_until: null,
      recovery_hold_reason: null,
      recovery_hold_count: 0,
    });
  });

  it("blocks advancing DMS when owner account is soft-deleted", async () => {
    await service.from("users").update({ deleted_at: new Date().toISOString() }).eq("id", userId);

    const t = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "ACTIVE",
      p_to: "REMINDER_SENT",
      p_event_type: "MISSED_CHECK_IN",
    });
    expect(t.error).toBeNull();
    expect(t.data).toBeNull();

    // Restore deleted_at for clean teardown
    await service.from("users").update({ deleted_at: null }).eq("id", userId);
  });

  it("preserves release_held_at on RELEASING switch under recovery hold without duplicating dms.release_held audit rows", async () => {
    // Advance cleanly from ACTIVE -> REMINDER_SENT -> GRACE_PERIOD -> ESCALATING
    for (const [from, to, ev, meta] of [
      ["ACTIVE", "REMINDER_SENT", "MISSED_CHECK_IN", {}],
      ["REMINDER_SENT", "GRACE_PERIOD", "MISSED_CHECK_IN", {}],
      ["GRACE_PERIOD", "ESCALATING", "ESCALATION_STEP", { currentEscalationStep: 1 }],
    ] as const) {
      const tr = await service.rpc("dms_transition", {
        p_switch_id: switchId,
        p_from: from,
        p_to: to,
        p_event_type: ev,
        p_metadata: meta as never,
      });
      expect(tr.error).toBeNull();
      expect(tr.data).toBeTruthy();
    }

    const { error: notifErr } = await service.from("notifications").insert({
      user_id: userId,
      type: "dms.escalating",
      title: "Warning",
      content: "Escalating",
      channel: "EMAIL",
      delivery_status: "DELIVERED",
      provider_message_id: "msg_delivered_releasing",
      metadata: { switchId },
    });
    expect(notifErr).toBeNull();

    const toReleasing = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "ESCALATING",
      p_to: "RELEASING",
      p_event_type: "ESCALATION_STEP",
    });
    expect(toReleasing.error).toBeNull();
    expect(toReleasing.data).toBeTruthy();

    // Apply recovery hold while already in RELEASING
    const hold = await service.rpc("dms_apply_recovery_hold", {
      p_user_id: userId,
      p_hours: 24,
      p_reason: "ADMIN_MFA_RESET",
    });
    expect(hold.error).toBeNull();

    // Two consecutive cron attempts must stay RELEASING, retain release_held_at, and emit only 1 audit row
    for (let i = 0; i < 2; i += 1) {
      const blocked = await service.rpc("dms_transition", {
        p_switch_id: switchId,
        p_from: "RELEASING",
        p_to: "RELEASED",
        p_event_type: "RELEASE",
      });
      expect(blocked.error).toBeNull();
      expect(blocked.data).toBeNull();
    }

    const { data: swAfter } = await service
      .from("dead_man_switches")
      .select("status, release_held_at")
      .eq("id", switchId)
      .single();
    expect(swAfter?.status).toBe("RELEASING");
    expect(swAfter?.release_held_at).toBeTruthy();

    const { count: heldAuditCount } = await service
      .from("audit_log")
      .select("id", { count: "exact", head: true })
      .eq("resource_id", switchId)
      .eq("action", "dms.release_held");
    // 1 from the ESCALATING recovery-hold test above + 1 new one from this RELEASING test = 2 total
    expect(heldAuditCount).toBe(2);

    // Clean recovery resets state back to ACTIVE
    const recovered = await service.rpc("dms_cancel_escalation_as_user", { p_user_id: userId });
    expect(recovered.error).toBeNull();
  });
});
