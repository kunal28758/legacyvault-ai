-- Contract migration: revoke direct PostgREST EXECUTE on finalize_legacy_plan
-- from client roles after deploying code that calls finalize_legacy_plan_as_user.

revoke all on function public.finalize_legacy_plan(uuid, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.finalize_legacy_plan(uuid, integer, boolean, text) to service_role;
