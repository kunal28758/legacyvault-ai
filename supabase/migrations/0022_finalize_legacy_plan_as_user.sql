-- Expand migration: route legacy plan finalization through a service_role-only
-- wrapper so callers cannot bypass MFA step-up or maintenance mode via direct
-- PostgREST RPC execution.

create or replace function public.finalize_legacy_plan_as_user(
  p_user_id uuid,
  p_plan_id uuid,
  p_expected_lock_version integer,
  p_acknowledge_incomplete boolean default false,
  p_corr text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_version uuid;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  v_version := public.finalize_legacy_plan(
    p_plan_id,
    p_expected_lock_version,
    coalesce(p_acknowledge_incomplete, false),
    p_corr
  );
  perform set_config('app.lv_acting_user_id', '', true);
  return v_version;
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

revoke all on function public.finalize_legacy_plan_as_user(uuid, uuid, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.finalize_legacy_plan_as_user(uuid, uuid, integer, boolean, text) to service_role;
