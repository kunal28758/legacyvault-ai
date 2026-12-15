-- =============================================================================
-- Migration 0017: MFA Recovery Protective Hold & DMS Release Safety Guards
-- =============================================================================
-- Purpose:
--  1. Add an additive, owner-visible, bounded recovery hold on dead_man_switches
--     so verified MFA account recovery during an active cycle blocks
--     irreversible release transitions without ever auto-releasing on expiry.
--  2. Ensure dms_transition() fails closed when the owner account is deleted
--     or when an active recovery hold is in effect.
--  3. Provide service_role-only dms_apply_recovery_hold() capped at 2 holds per
--     check-in cycle and at most 168 hours per hold to prevent indefinite abuse.
-- =============================================================================

alter table public.dead_man_switches
  add column if not exists recovery_hold_until  timestamptz,
  add column if not exists recovery_hold_reason text,
  add column if not exists recovery_hold_count  integer not null default 0;

do $$
begin
  alter table public.dead_man_switches
    add constraint dead_man_switches_recovery_hold_count_range
    check (recovery_hold_count between 0 and 2);
exception when duplicate_object then null;
end;
$$;

-- Keep hold state clean: release_held_* clears whenever leaving ESCALATING,
-- and recovery_hold_* clears when the owner returns the switch to ACTIVE or INACTIVE.
create or replace function public.lv_dms_clear_hold()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'ESCALATING' then
    new.release_held_at := null;
    new.release_hold_checked_at := null;
  end if;
  if new.status in ('ACTIVE', 'INACTIVE') and old.status is distinct from new.status then
    new.recovery_hold_until := null;
    new.recovery_hold_reason := null;
    new.recovery_hold_count := 0;
  end if;
  return new;
end;
$$;

-- Hardened background transition: preserves all 0009 warning-delivery & FOR UPDATE
-- guarantees while adding fail-closed owner-deletion and recovery-hold gates.
create or replace function public.dms_transition(
  p_switch_id uuid, p_from public.dms_status, p_to public.dms_status, p_event_type public.dms_event_type, p_metadata jsonb default '{}'::jsonb
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_sw      public.dead_man_switches%rowtype;
  v_event   uuid;
  v_contact record;
  v_next    timestamptz := nullif(p_metadata ->> 'nextCheckInAt', '')::timestamptz;
  v_step    integer := nullif(p_metadata ->> 'currentEscalationStep', '')::integer;
begin
  select * into v_sw from public.dead_man_switches s where s.id = p_switch_id for update;
  if not found then perform public.lv_raise_422('SWITCH_NOT_FOUND'); end if;
  if v_sw.status <> p_from then
    perform public.lv_raise_409('INVALID_TRANSITION', jsonb_build_object('current', v_sw.status, 'from', p_from, 'to', p_to));
  end if;
  if not (
       (p_from = 'ACTIVE'        and p_to = 'REMINDER_SENT')
    or (p_from = 'REMINDER_SENT' and p_to = 'GRACE_PERIOD')
    or (p_from = 'GRACE_PERIOD'  and p_to = 'ESCALATING')
    or (p_from = 'ESCALATING'    and p_to = 'ESCALATING')
    or (p_from = 'ESCALATING'    and p_to = 'RELEASING')
    or (p_from = 'RELEASING'     and p_to = 'RELEASED')
  ) then
    perform public.lv_raise_409('INVALID_TRANSITION', jsonb_build_object('from', p_from, 'to', p_to));
  end if;

  -- Never advance or release a deleted owner's switch.
  if exists (
    select 1 from public.users u where u.id = v_sw.user_id and u.deleted_at is not null
  ) then
    perform public.lv_audit(null, 'dms.transition_blocked', 'dead_man_switch', p_switch_id, 'DENIED',
      jsonb_build_object('ownerUserId', v_sw.user_id, 'reason', 'OWNER_DELETED', 'from', p_from, 'to', p_to), null);
    return null;
  end if;

  -- Bounded protective hold applied during verified account recovery: blocks
  -- irreversible release without auto-releasing on expiry.
  if p_to in ('RELEASING', 'RELEASED')
    and v_sw.recovery_hold_until is not null
    and v_sw.recovery_hold_until > now() then
    update public.dead_man_switches
       set release_held_at = coalesce(release_held_at, now()),
           release_hold_checked_at = now()
     where id = p_switch_id;
    if v_sw.release_held_at is null then
      perform public.lv_audit(null, 'dms.release_held', 'dead_man_switch', p_switch_id, 'DENIED',
        jsonb_build_object('ownerUserId', v_sw.user_id, 'reason', 'RECOVERY_HOLD_ACTIVE', 'recoveryHoldUntil', v_sw.recovery_hold_until), null);
    end if;
    return null;
  end if;

  -- Release gate (0009): a warning DELIVERED to the owner in this cycle.
  if p_to = 'RELEASING' and not exists (
    select 1 from public.notifications n
     where n.user_id = v_sw.user_id
       and n.type in ('dms.grace_period', 'dms.escalating', 'dms.release_held')
       and n.metadata ->> 'switchId' = p_switch_id::text
       and n.created_at >= coalesce(v_sw.last_check_in_at, v_sw.created_at)
       and n.delivery_status = 'DELIVERED'
       and n.provider_message_id is not null) then
    update public.dead_man_switches
       set release_held_at = coalesce(release_held_at, now()), release_hold_checked_at = now()
     where id = p_switch_id;
    if v_sw.release_held_at is null then
      perform public.lv_audit(null, 'dms.release_held', 'dead_man_switch', p_switch_id, 'DENIED',
        jsonb_build_object('ownerUserId', v_sw.user_id, 'reason', 'OWNER_WARNING_NOT_DELIVERED'), null);
    end if;
    return null;
  end if;

  if p_to = 'RELEASING' and v_sw.release_held_at is not null then
    perform public.lv_audit(null, 'dms.release_hold_cleared', 'dead_man_switch', p_switch_id, 'SUCCESS',
      jsonb_build_object('ownerUserId', v_sw.user_id, 'heldSince', v_sw.release_held_at,
                         'reason', 'OWNER_WARNING_DELIVERED'), null);
  end if;

  update public.dead_man_switches
     set status = p_to,
         next_check_in_at = coalesce(v_next, next_check_in_at),
         current_escalation_step = coalesce(v_step, current_escalation_step)
   where id = p_switch_id;

  v_event := public.lv_dms_event(p_switch_id, p_event_type, p_from::text, p_to::text, p_metadata);

  if (p_from = 'GRACE_PERIOD' and p_to = 'ESCALATING') or p_to = 'RELEASED' then
    for v_contact in
      select c.beneficiary_id from public.dead_man_switch_contacts c
        join public.beneficiaries b on b.id = c.beneficiary_id
       where c.dead_man_switch_id = p_switch_id and b.user_id = v_sw.user_id
         and b.deleted_at is null and b.status <> 'INACTIVE'
       order by c.notify_order
    loop
      if p_to = 'RELEASED' then
        perform public.lv_enqueue_access_delivery('DMS_RELEASE', v_event, v_contact.beneficiary_id,
          jsonb_build_object('switchId', p_switch_id, 'releaseEventId', v_event), false);
      else
        perform public.lv_enqueue_job('dms.contact-notice',
          jsonb_build_object('switchId', p_switch_id, 'beneficiaryId', v_contact.beneficiary_id, 'eventId', v_event),
          'dms.contact-notice:' || v_event::text || ':' || v_contact.beneficiary_id::text);
      end if;
    end loop;
  end if;

  perform public.lv_audit(null, 'dms.transition', 'dead_man_switch', p_switch_id, 'SUCCESS',
    jsonb_build_object('from', p_from, 'to', p_to, 'eventType', p_event_type, 'eventId', v_event, 'ownerUserId', v_sw.user_id), null);
  return v_event;
end;
$$;

-- Guarded protective hold applied ONLY by service_role during verified MFA recovery.
create or replace function public.dms_apply_recovery_hold(
  p_user_id uuid,
  p_hours   integer default 48,
  p_reason  text default 'ADMIN_MFA_RESET',
  p_corr    text default null
) returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  v_sw     public.dead_man_switches%rowtype;
  v_until  timestamptz;
  v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'ADMIN_MFA_RESET'), 120);
begin
  if p_hours is null or p_hours not between 1 and 168 then
    perform public.lv_raise_422('INVALID_INPUT', '{"field":"hours"}'::jsonb);
  end if;

  select * into v_sw from public.dead_man_switches s where s.user_id = p_user_id for update;
  if not found then return null; end if;
  if v_sw.status not in ('ACTIVE', 'REMINDER_SENT', 'GRACE_PERIOD', 'ESCALATING', 'RELEASING') then
    return null;
  end if;
  if v_sw.recovery_hold_count >= 2 then
    perform public.lv_raise_409('RECOVERY_HOLD_LIMIT_REACHED',
      jsonb_build_object('holdCount', v_sw.recovery_hold_count));
  end if;

  v_until := greatest(coalesce(v_sw.recovery_hold_until, now()), now() + make_interval(hours => p_hours));
  update public.dead_man_switches
     set recovery_hold_until = v_until,
         recovery_hold_reason = v_reason,
         recovery_hold_count = recovery_hold_count + 1
   where id = v_sw.id;

  perform public.lv_audit(null, 'dms.recovery_hold_applied', 'dead_man_switch', v_sw.id, 'SUCCESS',
    jsonb_build_object('ownerUserId', p_user_id, 'reason', v_reason, 'holdUntil', v_until,
                       'holdCount', v_sw.recovery_hold_count + 1, 'hours', p_hours), p_corr);
  return v_until;
end;
$$;

revoke all on function public.lv_dms_clear_hold() from public, anon, authenticated;
revoke all on function public.dms_transition(uuid, public.dms_status, public.dms_status, public.dms_event_type, jsonb) from public, anon, authenticated;
grant execute on function public.dms_transition(uuid, public.dms_status, public.dms_status, public.dms_event_type, jsonb) to service_role;
revoke all on function public.dms_apply_recovery_hold(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.dms_apply_recovery_hold(uuid, integer, text, text) to service_role;
