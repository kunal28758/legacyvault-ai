-- =============================================================================
-- Migration 0020: Consolidated Security Hardening (Step 1: Expand / Additive)
-- =============================================================================
-- Safe to apply BEFORE deploying the updated Next.js app: keeps existing
-- `authenticated` RPC grants intact until migration
-- `0021_revoke_direct_authenticated_rpcs.sql` runs after deployment.
--
-- Addresses:
--   VULN-001: Add `service_role`-only `*_as_user()` wrappers binding the
--             acting user ID strictly from a server-verified session via
--             transaction-local `app.lv_acting_user_id`, and reject
--             deletion-grace-period accounts inside `lv_require_user()`.
--             (Direct `authenticated` EXECUTE revokes move to migration 0021
--             for zero-downtime rollout.)
--   VULN-003: Atomic, lock-protected `admin_set_user_role()` RPC enforcing
--             active SUPER_ADMIN caller, non-deleted target, and >= 1 active
--             SUPER_ADMIN.
--   VULN-005: Block `dms_transition()` while `deletion_requested_at` is set, and
--             provide `dms_pause_for_deletion()` to pause switches across all
--             pre-RELEASED states when an owner requests deletion.
--   VULN-008: Persistent, atomic single-use replay table and RPC for Copilot
--             command confirmations (`copilot_consumed_confirmations`).
--   VULN-010: Harden `advisor_reviews` RLS invariants (plan ownership, 30-day
--             expiry cap, one-way revocation) and attach Class A audit triggers
--             on `advisor_reviews` and `advisor_comments`.
--   VULN-011: Exclude soft-deleted rows from `users_select_own` / `users_update_own`.
--   VULN-014: Cap `ea_request_access()` to at most one active unexpired
--             `VERIFYING` OTP challenge per emergency-access config and ignore
--             configs owned by deleted/grace-period accounts.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. VULN-011: Exclude soft-deleted users from direct PostgREST access
-- -----------------------------------------------------------------------------
drop policy if exists users_select_own on public.users;
create policy users_select_own on public.users
  for select to authenticated
  using (clerk_user_id = (select auth.jwt() ->> 'sub') and deleted_at is null);

drop policy if exists users_update_own on public.users;
create policy users_update_own on public.users
  for update to authenticated
  using (clerk_user_id = (select auth.jwt() ->> 'sub') and deleted_at is null)
  with check (clerk_user_id = (select auth.jwt() ->> 'sub') and deleted_at is null);

-- -----------------------------------------------------------------------------
-- 2. VULN-010: Advisor review RLS invariants & audit triggers
-- -----------------------------------------------------------------------------
do $$
begin
  alter table public.advisor_reviews
    add constraint advisor_reviews_expires_at_max
    check (expires_at <= created_at + interval '30 days') not valid;
exception when duplicate_object then null;
end;
$$;

drop policy if exists advisor_reviews_owner_insert on public.advisor_reviews;
create policy advisor_reviews_owner_insert
  on public.advisor_reviews for insert
  to authenticated
  with check (
    user_id = (select public.current_user_id())
    and (
      legacy_plan_id is null
      or exists (
        select 1
          from public.legacy_plans p
         where p.id = advisor_reviews.legacy_plan_id
           and p.user_id = (select public.current_user_id())
           and p.deleted_at is null
      )
    )
  );

drop policy if exists advisor_reviews_owner_update on public.advisor_reviews;
create policy advisor_reviews_owner_update
  on public.advisor_reviews for update
  to authenticated
  using (user_id = (select public.current_user_id()) and revoked_at is null)
  with check (user_id = (select public.current_user_id()) and revoked_at is not null);

-- Extend Class A audit trigger metadata allow-lists for advisor tables
-- (preserving 0013 audit minimization).
create or replace function public.audit_class_a_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old        jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  v_new        jsonb := to_jsonb(new);
  v_loggable   text[];
  v_redacted   text[];
  v_changed    text[] := '{}';
  v_previous   jsonb := '{}'::jsonb;
  v_current    jsonb := '{}'::jsonb;
  v_key        text;
  v_actor      uuid;
  v_role       text := public.current_jwt_role();
  v_resource   uuid;
  v_owner      uuid;
begin
  if current_setting('app.audit_in_function', true) = 'on' then
    return new;
  end if;

  case tg_table_name
    when 'users' then
      v_loggable := array['preferences','notification_preferences','security_preferences','onboarding_completed_at'];
      v_redacted := array['identification_details','role','email','email_verified','mfa_enabled','name',
                          'clerk_user_id','last_login_at','deletion_requested_at','deleted_at'];
    when 'beneficiaries' then
      v_loggable := array['status','invited_at','activated_at','deleted_at'];
      v_redacted := '{}';
    when 'financial_assets' then
      v_loggable := array['category','currency','deleted_at'];
      v_redacted := array['account_number','policy_number'];
    when 'physical_assets' then
      v_loggable := array['category','currency','deleted_at'];
      v_redacted := '{}';
    when 'digital_assets' then
      v_loggable := array['category','currency','deleted_at'];
      v_redacted := array['credentials','recovery_info'];
    when 'folders' then
      v_loggable := array['parent_id','deleted_at'];
      v_redacted := '{}';
    when 'documents' then
      v_loggable := array['folder_id','scan_status','current_version_id','deleted_at'];
      v_redacted := array['storage_key','encryption_key_id'];
    when 'video_messages' then
      v_loggable := array['delivery_condition','scan_status','deleted_at'];
      v_redacted := array['storage_key','encryption_key_id'];
    when 'advisor_reviews' then
      v_loggable := array['advisor_role','expires_at','revoked_at','last_viewed_at'];
      v_redacted := array['token_hash','advisor_email'];
    when 'advisor_comments' then
      v_loggable := array['section_key','resolved'];
      v_redacted := '{}';
    else
      v_loggable := '{}';
      v_redacted := '{}';
  end case;

  for v_key in select jsonb_object_keys(v_new) loop
    if v_key in ('id','user_id','created_at','updated_at') then
      continue;
    end if;
    if tg_op = 'INSERT' or (v_new -> v_key) is distinct from (v_old -> v_key) then
      v_changed := v_changed || v_key;
      if v_key = any (v_loggable) then
        if tg_op = 'UPDATE' then v_previous := v_previous || jsonb_build_object(v_key, v_old -> v_key); end if;
        v_current := v_current || jsonb_build_object(v_key, v_new -> v_key);
      elsif v_key = any (v_redacted) then
        if tg_op = 'UPDATE' then v_previous := v_previous || jsonb_build_object(v_key, '[encrypted]'); end if;
        v_current := v_current || jsonb_build_object(v_key, '[encrypted]');
      else
        if tg_op = 'UPDATE' then v_previous := v_previous || jsonb_build_object(v_key, '[protected]'); end if;
        v_current := v_current || jsonb_build_object(v_key, '[protected]');
      end if;
    end if;
  end loop;

  if tg_op = 'UPDATE' and cardinality(v_changed) = 0 then
    return new;
  end if;

  v_resource := (v_new ->> 'id')::uuid;
  v_owner := case when tg_table_name = 'users' then v_resource else (v_new ->> 'user_id')::uuid end;
  v_actor := case when v_role = 'authenticated' then public.current_user_id() else null end;

  insert into public.audit_log
    (actor_id, actor_role, action, resource_type, resource_id, outcome, metadata, correlation_id)
  values (
    v_actor,
    coalesce(v_role, current_user),
    tg_table_name || case when tg_op = 'INSERT' then '.row_created' else '.row_changed' end,
    tg_table_name,
    v_resource,
    'SUCCESS',
    jsonb_build_object(
      'source', 'db_trigger',
      'db_role', coalesce(v_role, current_user),
      'owner_user_id', v_owner,
      'changed', to_jsonb(v_changed),
      'previous', case when tg_op = 'UPDATE' then v_previous else null end,
      'new', v_current
    ),
    nullif(current_setting('app.correlation_id', true), '')
  );
  return new;
end;
$$;
revoke all on function public.audit_class_a_change() from public, anon, authenticated;

drop trigger if exists advisor_reviews_audit on public.advisor_reviews;
create trigger advisor_reviews_audit
  after insert or update on public.advisor_reviews
  for each row execute function public.audit_class_a_change();

drop trigger if exists advisor_comments_audit on public.advisor_comments;
create trigger advisor_comments_audit
  after insert or update on public.advisor_comments
  for each row execute function public.audit_class_a_change();

-- -----------------------------------------------------------------------------
-- 3. VULN-001: Auth prologue hardening + service_role-only wrappers
-- -----------------------------------------------------------------------------
create or replace function public.lv_require_user()
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_sub        text := auth.jwt() ->> 'sub';
  v_role       text := public.current_jwt_role();
  v_acting_raw text := nullif(current_setting('app.lv_acting_user_id', true), '');
  v_user       uuid;
begin
  -- Server-side wrapper path: accepted strictly for `service_role` JWT calls
  -- after the Next.js API layer verified session, MFA, step-up and rate limits.
  if v_acting_raw is not null and v_role = 'service_role' then
    select u.id into v_user
      from public.users u
     where u.id = v_acting_raw::uuid
       and u.deleted_at is null
       and u.deletion_requested_at is null;
    if v_user is null then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    perform set_config('app.audit_in_function', 'on', true);
    return v_user;
  end if;

  if v_sub is null or v_sub = '' then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  select u.id into v_user
    from public.users u
   where u.clerk_user_id = v_sub
     and u.deleted_at is null
     and u.deletion_requested_at is null;
  if v_user is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.audit_in_function', 'on', true);
  return v_user;
end;
$$;
revoke all on function public.lv_require_user() from public, anon, authenticated;

-- Direct `authenticated` EXECUTE revokes are deferred to migration
-- `0021_revoke_direct_authenticated_rpcs.sql` so the live app keeps working
-- until the updated deployment rolls out (zero-downtime expand -> deploy -> contract).

-- Thin service_role-only wrappers (transaction-local acting user binding).
create or replace function public.dms_configure_as_user(
  p_user_id uuid, p_config jsonb, p_contact_beneficiary_ids uuid[], p_release_scope jsonb, p_corr text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  v_id := public.dms_configure(p_config, p_contact_beneficiary_ids, p_release_scope, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
  return v_id;
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.dms_pause_as_user(p_user_id uuid, p_corr text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.dms_pause(p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.dms_resume_as_user(p_user_id uuid, p_corr text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.dms_resume(p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.dms_disable_as_user(p_user_id uuid, p_corr text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.dms_disable(p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.dms_check_in_as_user(p_user_id uuid, p_corr text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.dms_check_in(p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.dms_cancel_escalation_as_user(p_user_id uuid, p_corr text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.dms_cancel_escalation(p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.ea_configure_contact_as_user(
  p_user_id uuid, p_beneficiary_id uuid, p_access_scope jsonb,
  p_on_timeout public.ea_on_timeout default 'WAIT',
  p_timeout_hours integer default null, p_request_expiry_hours integer default 72,
  p_access_duration_hours integer default 72, p_corr text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  v_id := public.ea_configure_contact(p_beneficiary_id, p_access_scope, p_on_timeout, p_timeout_hours, p_request_expiry_hours, p_access_duration_hours, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
  return v_id;
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.ea_update_contact_as_user(
  p_user_id uuid, p_config_id uuid, p_access_scope jsonb default null,
  p_on_timeout public.ea_on_timeout default null, p_timeout_hours integer default null,
  p_request_expiry_hours integer default null, p_access_duration_hours integer default null,
  p_corr text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.ea_update_contact(p_config_id, p_access_scope, p_on_timeout, p_timeout_hours, p_request_expiry_hours, p_access_duration_hours, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.ea_remove_contact_as_user(
  p_user_id uuid, p_config_id uuid, p_corr text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.ea_remove_contact(p_config_id, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.ea_decide_request_as_user(
  p_user_id uuid, p_request_id uuid, p_decision text, p_corr text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.ea_decide_request(p_request_id, p_decision, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.ea_revoke_as_user(
  p_user_id uuid, p_request_id uuid, p_corr text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.ea_revoke(p_request_id, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.confirm_ai_draft_as_user(
  p_user_id uuid, p_draft_id uuid, p_version_id uuid, p_corr text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.confirm_ai_draft(p_draft_id, p_version_id, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.issue_access_token_as_user(
  p_user_id uuid, p_beneficiary_id uuid, p_scope jsonb, p_token_hash text,
  p_expires_at timestamptz, p_corr text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  v_id := public.issue_access_token(p_beneficiary_id, p_scope, p_token_hash, p_expires_at, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
  return v_id;
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.issue_document_share_token_as_user(
  p_user_id uuid, p_beneficiary_id uuid, p_token_hash text,
  p_expires_at timestamptz, p_corr text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  v_id := public.issue_document_share_token(p_beneficiary_id, p_token_hash, p_expires_at, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
  return v_id;
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.resend_access_token_as_user(
  p_user_id uuid, p_token_id uuid, p_token_hash text,
  p_expires_at timestamptz, p_corr text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  v_id := public.resend_access_token(p_token_id, p_token_hash, p_expires_at, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
  return v_id;
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

create or replace function public.set_encrypted_fields_as_user(
  p_user_id uuid, p_resource_type text, p_resource_id uuid, p_fields jsonb, p_corr text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  perform set_config('app.lv_acting_user_id', p_user_id::text, true);
  perform public.set_encrypted_fields(p_resource_type, p_resource_id, p_fields, p_corr);
  perform set_config('app.lv_acting_user_id', '', true);
exception when others then
  perform set_config('app.lv_acting_user_id', '', true);
  raise;
end;
$$;

revoke all on function public.dms_configure_as_user(uuid, jsonb, uuid[], jsonb, text) from public, anon, authenticated;
grant execute on function public.dms_configure_as_user(uuid, jsonb, uuid[], jsonb, text) to service_role;
revoke all on function public.dms_pause_as_user(uuid, text) from public, anon, authenticated;
grant execute on function public.dms_pause_as_user(uuid, text) to service_role;
revoke all on function public.dms_resume_as_user(uuid, text) from public, anon, authenticated;
grant execute on function public.dms_resume_as_user(uuid, text) to service_role;
revoke all on function public.dms_disable_as_user(uuid, text) from public, anon, authenticated;
grant execute on function public.dms_disable_as_user(uuid, text) to service_role;
revoke all on function public.dms_check_in_as_user(uuid, text) from public, anon, authenticated;
grant execute on function public.dms_check_in_as_user(uuid, text) to service_role;
revoke all on function public.dms_cancel_escalation_as_user(uuid, text) from public, anon, authenticated;
grant execute on function public.dms_cancel_escalation_as_user(uuid, text) to service_role;
revoke all on function public.ea_configure_contact_as_user(uuid, uuid, jsonb, public.ea_on_timeout, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.ea_configure_contact_as_user(uuid, uuid, jsonb, public.ea_on_timeout, integer, integer, integer, text) to service_role;
revoke all on function public.ea_update_contact_as_user(uuid, uuid, jsonb, public.ea_on_timeout, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.ea_update_contact_as_user(uuid, uuid, jsonb, public.ea_on_timeout, integer, integer, integer, text) to service_role;
revoke all on function public.ea_remove_contact_as_user(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ea_remove_contact_as_user(uuid, uuid, text) to service_role;
revoke all on function public.ea_decide_request_as_user(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.ea_decide_request_as_user(uuid, uuid, text, text) to service_role;
revoke all on function public.ea_revoke_as_user(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ea_revoke_as_user(uuid, uuid, text) to service_role;
revoke all on function public.confirm_ai_draft_as_user(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_ai_draft_as_user(uuid, uuid, uuid, text) to service_role;
revoke all on function public.issue_access_token_as_user(uuid, uuid, jsonb, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.issue_access_token_as_user(uuid, uuid, jsonb, text, timestamptz, text) to service_role;
revoke all on function public.issue_document_share_token_as_user(uuid, uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.issue_document_share_token_as_user(uuid, uuid, text, timestamptz, text) to service_role;
revoke all on function public.resend_access_token_as_user(uuid, uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.resend_access_token_as_user(uuid, uuid, text, timestamptz, text) to service_role;
revoke all on function public.set_encrypted_fields_as_user(uuid, text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.set_encrypted_fields_as_user(uuid, text, uuid, jsonb, text) to service_role;

-- -----------------------------------------------------------------------------
-- 4. VULN-005: Pause active-escalation DMS on deletion + block grace-period
--    accounts in dms_transition()
-- -----------------------------------------------------------------------------
create or replace function public.dms_pause_for_deletion(
  p_user_id uuid, p_corr text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sw      public.dead_man_switches%rowtype;
  v_revoked integer := 0;
begin
  if p_user_id is null then perform public.lv_forbidden(); end if;
  select * into v_sw from public.dead_man_switches s where s.user_id = p_user_id for update;
  if not found then return; end if;
  if v_sw.status not in ('ACTIVE', 'REMINDER_SENT', 'GRACE_PERIOD', 'ESCALATING', 'RELEASING') then
    return;
  end if;

  if v_sw.status in ('ESCALATING', 'RELEASING') then
    update public.access_tokens set revoked_at = now(), revoked_reason = 'OWNER'
     where dead_man_switch_id = v_sw.id and grant_type = 'DMS_RELEASE' and revoked_at is null;
    get diagnostics v_revoked = row_count;
  end if;

  update public.dead_man_switches
     set status = 'PAUSED', paused_at = now(), current_escalation_step = 0
   where id = v_sw.id;

  perform public.lv_dms_event(v_sw.id, 'PAUSE', v_sw.status::text, 'PAUSED',
    jsonb_build_object('reason', 'ACCOUNT_DELETION_REQUESTED', 'releaseTokensRevoked', v_revoked));
  perform public.lv_audit(p_user_id, 'dms.paused', 'dead_man_switch', v_sw.id, 'SUCCESS',
    jsonb_build_object('previousStatus', v_sw.status, 'reason', 'ACCOUNT_DELETION_REQUESTED',
                       'releaseTokensRevoked', v_revoked), p_corr);
end;
$$;
revoke all on function public.dms_pause_for_deletion(uuid, text) from public, anon, authenticated;
grant execute on function public.dms_pause_for_deletion(uuid, text) to service_role;

create or replace function public.dms_transition(
  p_switch_id uuid, p_from public.dms_status, p_to public.dms_status, p_event_type public.dms_event_type, p_metadata jsonb default '{}'::jsonb
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_sw      public.dead_man_switches%rowtype;
  v_owner   record;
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

  -- Never advance or release a deleted or deletion-grace-period owner's switch.
  select u.deleted_at, u.deletion_requested_at into v_owner
    from public.users u where u.id = v_sw.user_id;
  if v_owner.deleted_at is not null or v_owner.deletion_requested_at is not null then
    perform public.lv_audit(null, 'dms.transition_blocked', 'dead_man_switch', p_switch_id, 'DENIED',
      jsonb_build_object(
        'ownerUserId', v_sw.user_id,
        'reason', case when v_owner.deleted_at is not null then 'OWNER_DELETED' else 'OWNER_DELETION_PENDING' end,
        'from', p_from,
        'to', p_to
      ), null);
    return null;
  end if;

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
revoke all on function public.dms_transition(uuid, public.dms_status, public.dms_status, public.dms_event_type, jsonb) from public, anon, authenticated;
grant execute on function public.dms_transition(uuid, public.dms_status, public.dms_status, public.dms_event_type, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- 5. VULN-003: Atomic last-SUPER_ADMIN role change RPC
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_user_role(
  p_admin_id uuid, p_target_id uuid, p_role public.user_role, p_corr text default null
) returns public.user_role
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin        public.users%rowtype;
  v_target       public.users%rowtype;
  v_other_admins integer;
begin
  perform pg_advisory_xact_lock(hashtext('legacyvault:admin_roles'));

  if p_admin_id = p_target_id then
    perform public.lv_raise_422('SELF_ROLE_CHANGE');
  end if;

  select * into v_admin from public.users u
   where u.id = p_admin_id
     and u.role = 'SUPER_ADMIN'
     and u.deleted_at is null
     and u.deletion_requested_at is null
   for update;
  if not found then
    perform public.lv_forbidden();
  end if;

  select * into v_target from public.users u
   where u.id = p_target_id
     and u.deleted_at is null
     and u.deletion_requested_at is null
   for update;
  if not found then
    perform public.lv_raise_422('USER_NOT_ACTIVE');
  end if;

  if v_target.role = 'SUPER_ADMIN' and p_role = 'USER' then
    select count(*) into v_other_admins
      from public.users u
     where u.role = 'SUPER_ADMIN'
       and u.deleted_at is null
       and u.deletion_requested_at is null
       and u.id <> p_target_id;
    if v_other_admins = 0 then
      perform public.lv_raise_409('LAST_SUPER_ADMIN');
    end if;
  end if;

  update public.users set role = p_role where id = p_target_id;

  perform public.lv_audit(p_admin_id, 'admin.role_changed', 'users', p_target_id, 'SUCCESS',
    jsonb_build_object('from', v_target.role, 'to', p_role), p_corr);
  return v_target.role;
end;
$$;
revoke all on function public.admin_set_user_role(uuid, uuid, public.user_role, text) from public, anon, authenticated;
grant execute on function public.admin_set_user_role(uuid, uuid, public.user_role, text) to service_role;

-- -----------------------------------------------------------------------------
-- 6. VULN-008: Persistent single-use Copilot confirmation replay store
-- -----------------------------------------------------------------------------
create table if not exists public.copilot_consumed_confirmations (
  jti        uuid primary key,
  expires_at timestamptz not null
);

create index if not exists copilot_consumed_confirmations_expires_idx
  on public.copilot_consumed_confirmations (expires_at);

alter table public.copilot_consumed_confirmations enable row level security;
revoke all on table public.copilot_consumed_confirmations from public, anon, authenticated;

create or replace function public.consume_copilot_confirmation(
  p_jti uuid, p_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted uuid;
begin
  if p_jti is null or p_expires_at is null or p_expires_at <= now() then
    return false;
  end if;

  delete from public.copilot_consumed_confirmations where expires_at <= now();

  insert into public.copilot_consumed_confirmations (jti, expires_at)
  values (p_jti, p_expires_at)
  on conflict (jti) do nothing
  returning jti into v_inserted;

  return v_inserted is not null;
end;
$$;
revoke all on function public.consume_copilot_confirmation(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_copilot_confirmation(uuid, timestamptz) to service_role;

-- -----------------------------------------------------------------------------
-- 7. VULN-014: Cap emergency-access OTP requests to 1 active challenge per config
-- -----------------------------------------------------------------------------
create or replace function public.ea_request_access(
  p_config_id uuid, p_requester_email text, p_otp_hash text
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_cfg   public.emergency_access_configs%rowtype;
  v_ben   public.beneficiaries%rowtype;
  v_id    uuid;
begin
  if p_otp_hash !~ '^[0-9a-f]{64}$' then perform public.lv_raise_422('INVALID_OTP_HASH'); end if;
  select * into v_cfg from public.emergency_access_configs c
   where c.id = p_config_id and c.status = 'ACTIVE' and c.deleted_at is null
   for update;
  if not found then return null; end if;

  if exists (
    select 1 from public.users u
     where u.id = v_cfg.user_id
       and (u.deleted_at is not null or u.deletion_requested_at is not null)
  ) then
    return null;
  end if;

  select * into v_ben from public.beneficiaries b
   where b.id = v_cfg.beneficiary_id and b.deleted_at is null and b.status <> 'INACTIVE';
  if not found or v_ben.email <> lower(trim(p_requester_email)) then
    perform public.lv_audit(null, 'ea.request_rejected', 'emergency_access_config', p_config_id, 'DENIED',
      jsonb_build_object('reason', 'EMAIL_MISMATCH_OR_INELIGIBLE'), null);
    return null;
  end if;

  if exists (
    select 1 from public.emergency_access_requests r
     where r.config_id = p_config_id
       and r.status = 'VERIFYING'
       and r.otp_expires_at > now()
  ) then
    perform public.lv_audit(null, 'ea.request_throttled', 'emergency_access_config', p_config_id, 'DENIED',
      jsonb_build_object('reason', 'ACTIVE_CHALLENGE_EXISTS'), null);
    return null;
  end if;

  insert into public.emergency_access_requests
    (config_id, requester_email, status, otp_hash, otp_expires_at, request_expires_at)
  values (p_config_id, v_ben.email, 'VERIFYING', p_otp_hash, now() + interval '15 minutes',
          now() + make_interval(hours => v_cfg.request_expiry_hours))
  returning id into v_id;

  perform public.lv_audit(null, 'ea.request_created', 'emergency_access_request', v_id, 'SUCCESS',
    jsonb_build_object('configId', p_config_id, 'ownerUserId', v_cfg.user_id, 'beneficiaryId', v_cfg.beneficiary_id), null);
  return v_id;
end;
$$;
revoke all on function public.ea_request_access(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ea_request_access(uuid, text, text) to service_role;
