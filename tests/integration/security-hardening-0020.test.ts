import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { TypedSupabaseClient } from "@/lib/db/server";

import {
  createServiceScopedClient,
  createUserScopedClient,
  isLocalStackAvailable,
} from "../helpers/db";

const available = await isLocalStackAvailable();
let service: TypedSupabaseClient;
const RUN = crypto.randomUUID().slice(0, 8);
const ADMIN_CLERK = `user_sec0020_admin_${RUN}`;
const USER_CLERK = `user_sec0020_user_${RUN}`;
const DELETED_CLERK = `user_sec0020_del_${RUN}`;

let adminId = "";
let userId = "";
let deletedId = "";
let adminPlanId = "";
let userPlanId = "";
let switchId = "";

beforeAll(async () => {
  if (!available) return;
  service = createServiceScopedClient() as unknown as TypedSupabaseClient;

  const { data: users, error } = await service
    .from("users")
    .insert([
      {
        clerk_user_id: ADMIN_CLERK,
        email: `admin-${RUN}@example.com`,
        name: "Sec Admin",
        role: "SUPER_ADMIN",
        email_verified: true,
      },
      {
        clerk_user_id: USER_CLERK,
        email: `user-${RUN}@example.com`,
        name: "Sec User",
        role: "USER",
        email_verified: true,
      },
      {
        clerk_user_id: DELETED_CLERK,
        email: `del-${RUN}@example.com`,
        name: "Sec Deleted",
        role: "USER",
        email_verified: true,
        deleted_at: new Date().toISOString(),
      },
    ])
    .select("id, clerk_user_id");
  if (error) throw error;
  adminId = users.find((u) => u.clerk_user_id === ADMIN_CLERK)!.id;
  userId = users.find((u) => u.clerk_user_id === USER_CLERK)!.id;
  deletedId = users.find((u) => u.clerk_user_id === DELETED_CLERK)!.id;

  const { data: plans, error: planErr } = await service
    .from("legacy_plans")
    .insert([
      { user_id: adminId, status: "DRAFT", version: 1, current_step: 1, steps_data: {} },
      { user_id: userId, status: "DRAFT", version: 1, current_step: 1, steps_data: {} },
    ])
    .select("id, user_id");
  if (planErr) throw planErr;
  adminPlanId = plans.find((p) => p.user_id === adminId)!.id;
  userPlanId = plans.find((p) => p.user_id === userId)!.id;
});

afterAll(async () => {
  if (!available) return;
  const ids = [adminId, userId, deletedId].filter(Boolean);
  await service.from("access_tokens").delete().in("owner_user_id", ids);
  await service.from("advisor_comments").delete().in("user_id", ids);
  await service.from("advisor_reviews").delete().in("user_id", ids);
  await service.from("dead_man_switches").delete().in("user_id", ids);
  await service.from("emergency_access_configs").delete().in("user_id", ids);
  await service.from("legacy_plans").delete().in("user_id", ids);
  await service.from("beneficiaries").delete().in("user_id", ids);
  await service.from("financial_assets").delete().in("user_id", ids);
  await service.from("users").delete().in("id", ids);
});

describe.skipIf(!available)("migration 0020 security hardening", () => {
  it("blocks soft-deleted users from reading or updating public.users (VULN-011)", async () => {
    const asDeleted = await createUserScopedClient(DELETED_CLERK);
    const { data: readRows } = await asDeleted.from("users").select("id");
    expect(readRows).toEqual([]);

    const { error: updErr, data: updRows } = await asDeleted
      .from("users")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("id", deletedId)
      .select("id");
    expect(updErr).toBeNull();
    expect(updRows ?? []).toEqual([]);
  });

  it("enforces advisor_reviews plan ownership, 30-day cap, and one-way revoke (VULN-010)", async () => {
    const asUser = await createUserScopedClient(USER_CLERK);
    const in10Days = new Date(Date.now() + 10 * 86_400_000).toISOString();
    const in45Days = new Date(Date.now() + 45 * 86_400_000).toISOString();

    const foreignPlan = await asUser.from("advisor_reviews").insert({
      user_id: userId,
      legacy_plan_id: adminPlanId,
      advisor_name: "Counsel",
      advisor_email: "counsel@example.com",
      advisor_role: "LEGAL_ADVISOR",
      token_hash: "a".repeat(64),
      expires_at: in10Days,
    });
    expect(foreignPlan.error).not.toBeNull();

    const tooLong = await asUser.from("advisor_reviews").insert({
      user_id: userId,
      legacy_plan_id: userPlanId,
      advisor_name: "Counsel",
      advisor_email: "counsel@example.com",
      advisor_role: "LEGAL_ADVISOR",
      token_hash: "b".repeat(64),
      expires_at: in45Days,
    });
    expect(tooLong.error).not.toBeNull();

    const valid = await asUser
      .from("advisor_reviews")
      .insert({
        user_id: userId,
        legacy_plan_id: userPlanId,
        advisor_name: "Counsel",
        advisor_email: "counsel@example.com",
        advisor_role: "LEGAL_ADVISOR",
        token_hash: "c".repeat(64),
        expires_at: in10Days,
      })
      .select("id")
      .single();
    expect(valid.error).toBeNull();

    const revoked = await asUser
      .from("advisor_reviews")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", valid.data!.id)
      .select("id");
    expect(revoked.error).toBeNull();
    expect(revoked.data).toHaveLength(1);

    // Un-revoking must fail RLS check.
    const unrevoked = await asUser
      .from("advisor_reviews")
      .update({ revoked_at: null })
      .eq("id", valid.data!.id)
      .select("id");
    expect(unrevoked.error !== null || (unrevoked.data ?? []).length === 0).toBe(true);
  });

  it("consumes Copilot confirmation jti atomically once (VULN-008)", async () => {
    const jti = crypto.randomUUID();
    const exp = new Date(Date.now() + 60_000).toISOString();
    const first = await service.rpc("consume_copilot_confirmation", {
      p_jti: jti,
      p_expires_at: exp,
    });
    const second = await service.rpc("consume_copilot_confirmation", {
      p_jti: jti,
      p_expires_at: exp,
    });
    expect(first.error).toBeNull();
    expect(first.data).toBe(true);
    expect(second.error).toBeNull();
    expect(second.data).toBe(false);

    const asUser = await createUserScopedClient(USER_CLERK);
    expect(
      (await asUser.rpc("consume_copilot_confirmation", { p_jti: jti, p_expires_at: exp })).error
        ?.code,
    ).toBe("42501");
  });

  it("rejects non-admin/self/deleted role changes via admin_set_user_role (VULN-003)", async () => {
    const selfChange = await service.rpc("admin_set_user_role", {
      p_admin_id: adminId,
      p_target_id: adminId,
      p_role: "USER",
    });
    expect(selfChange.error?.code).toBe("LV422");

    const deletedTarget = await service.rpc("admin_set_user_role", {
      p_admin_id: adminId,
      p_target_id: deletedId,
      p_role: "SUPER_ADMIN",
    });
    expect(deletedTarget.error?.code).toBe("LV422");

    const nonAdminActor = await service.rpc("admin_set_user_role", {
      p_admin_id: userId,
      p_target_id: adminId,
      p_role: "USER",
    });
    expect(nonAdminActor.error?.code).toBe("42501");
  });

  it("pauses an escalating DMS on deletion and blocks transitions while deletion is pending (VULN-005)", async () => {
    const { data: ben, error: benErr } = await service
      .from("beneficiaries")
      .insert({
        user_id: userId,
        name: "Heir 0020",
        relationship: "Friend",
        email: `heir-${RUN}@example.com`,
      })
      .select("id")
      .single();
    if (benErr) throw benErr;

    const { data: asset, error: assetErr } = await service
      .from("financial_assets")
      .insert({ user_id: userId, name: "Bank 0020", category: "BANK_ACCOUNT" })
      .select("id")
      .single();
    if (assetErr) throw assetErr;

    const cfg = await service.rpc("dms_configure_as_user", {
      p_user_id: userId,
      p_config: {
        inactivityPeriodDays: 30,
        checkInFrequencyDays: 7,
        escalationDelayHours: 24,
        escalationRules: { steps: 1 },
      },
      p_contact_beneficiary_ids: [ben.id],
      p_release_scope: {
        documents: [],
        assets: [{ type: "FINANCIAL_ASSET", id: asset.id }],
        videos: [],
        planSections: [],
      },
    });
    expect(cfg.error).toBeNull();
    switchId = cfg.data as string;

    expect(
      (
        await service.rpc("dms_transition", {
          p_switch_id: switchId,
          p_from: "ACTIVE",
          p_to: "REMINDER_SENT",
          p_event_type: "MISSED_CHECK_IN",
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await service.rpc("dms_transition", {
          p_switch_id: switchId,
          p_from: "REMINDER_SENT",
          p_to: "GRACE_PERIOD",
          p_event_type: "MISSED_CHECK_IN",
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await service.rpc("dms_transition", {
          p_switch_id: switchId,
          p_from: "GRACE_PERIOD",
          p_to: "ESCALATING",
          p_event_type: "ESCALATION_STEP",
        })
      ).error,
    ).toBeNull();

    // Pending deletion blocks advancing the switch.
    await service
      .from("users")
      .update({ deletion_requested_at: new Date().toISOString() })
      .eq("id", userId);
    const blocked = await service.rpc("dms_transition", {
      p_switch_id: switchId,
      p_from: "ESCALATING",
      p_to: "ESCALATING",
      p_event_type: "ESCALATION_STEP",
    });
    expect(blocked.error).toBeNull();
    expect(blocked.data).toBeNull();

    // dms_pause_for_deletion pauses directly from ESCALATING.
    const paused = await service.rpc("dms_pause_for_deletion", { p_user_id: userId });
    expect(paused.error).toBeNull();
    const { data: sw } = await service
      .from("dead_man_switches")
      .select("status")
      .eq("id", switchId)
      .single();
    expect(sw?.status).toBe("PAUSED");

    // Reset deletion flag so cleanup is straightforward.
    await service.from("users").update({ deletion_requested_at: null }).eq("id", userId);
  });

  it("caps ea_request_access to one active unexpired VERIFYING challenge (VULN-014)", async () => {
    const { data: ben, error: benErr } = await service
      .from("beneficiaries")
      .insert({
        user_id: userId,
        name: "EA 0020",
        relationship: "Friend",
        email: `ea-${RUN}@example.com`,
      })
      .select("id, email")
      .single();
    if (benErr) throw benErr;

    const { data: asset } = await service
      .from("financial_assets")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .single();

    const cfg = await service.rpc("ea_configure_contact_as_user", {
      p_user_id: userId,
      p_beneficiary_id: ben.id,
      p_access_scope: {
        documents: [],
        assets: [{ type: "FINANCIAL_ASSET", id: asset!.id }],
        videos: [],
        planSections: [],
      },
      p_on_timeout: "WAIT",
    });
    expect(cfg.error).toBeNull();

    const first = await service.rpc("ea_request_access", {
      p_config_id: cfg.data as string,
      p_requester_email: ben.email,
      p_otp_hash: "1".repeat(64),
    });
    const second = await service.rpc("ea_request_access", {
      p_config_id: cfg.data as string,
      p_requester_email: ben.email,
      p_otp_hash: "2".repeat(64),
    });
    expect(first.error).toBeNull();
    expect(first.data).toBeTruthy();
    expect(second.error).toBeNull();
    expect(second.data).toBeNull();
  });
});
