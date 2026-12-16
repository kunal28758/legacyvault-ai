-- 0019_performance_indexes.sql
-- Additive, rollback-safe composite & partial indexes matched to verified hot paths.
-- Local Docker Supabase testing ONLY (do not run against production without owner approval).
--
-- Rollback instructions:
--   DROP INDEX IF EXISTS
--     public.documents_user_created_live_idx,
--     public.documents_user_folder_live_idx,
--     public.beneficiaries_user_status_live_idx,
--     public.financial_assets_user_created_live_idx,
--     public.physical_assets_user_created_live_idx,
--     public.digital_assets_user_created_live_idx,
--     public.audit_log_actor_created_idx,
--     public.notifications_user_created_idx,
--     public.beneficiary_assignments_user_resource_idx,
--     public.dead_man_switches_scan_active_idx,
--     public.ea_requests_status_expiries_idx,
--     public.upload_sessions_status_expires_idx,
--     public.jobs_status_finished_idx;

create index if not exists documents_user_created_live_idx
  on public.documents (user_id, created_at desc)
  where deleted_at is null;

create index if not exists documents_user_folder_live_idx
  on public.documents (user_id, folder_id)
  where deleted_at is null;

create index if not exists beneficiaries_user_status_live_idx
  on public.beneficiaries (user_id, status)
  where deleted_at is null;

create index if not exists financial_assets_user_created_live_idx
  on public.financial_assets (user_id, created_at desc)
  where deleted_at is null;

create index if not exists physical_assets_user_created_live_idx
  on public.physical_assets (user_id, created_at desc)
  where deleted_at is null;

create index if not exists digital_assets_user_created_live_idx
  on public.digital_assets (user_id, created_at desc)
  where deleted_at is null;

create index if not exists audit_log_actor_created_idx
  on public.audit_log (actor_id, created_at desc);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create index if not exists beneficiary_assignments_user_resource_idx
  on public.beneficiary_assignments (user_id, resource_type, resource_id);

create index if not exists dead_man_switches_scan_active_idx
  on public.dead_man_switches (status, next_check_in_at)
  where status in ('ACTIVE', 'REMINDER_SENT', 'GRACE_PERIOD', 'ESCALATING', 'RELEASING');

create index if not exists ea_requests_status_expiries_idx
  on public.emergency_access_requests (status, request_expires_at, expires_at);

create index if not exists upload_sessions_status_expires_idx
  on public.upload_sessions (status, expires_at);

create index if not exists jobs_status_finished_idx
  on public.jobs (status, finished_at desc);
