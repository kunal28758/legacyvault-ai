-- =============================================================================
-- Migration 0018: Preserve release_held_at on RELEASING under recovery hold
-- =============================================================================
-- Additive and forward-only. Fixes lv_dms_clear_hold() wiping release_held_at
-- immediately when dms_transition('RELEASING' -> 'RELEASED') records a recovery
-- hold on a switch already in RELEASING, which otherwise emitted repeated
-- hourly dms.release_held audit rows.
-- =============================================================================

create or replace function public.lv_dms_clear_hold()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status not in ('ESCALATING', 'RELEASING') then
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

revoke all on function public.lv_dms_clear_hold() from public, anon, authenticated;
