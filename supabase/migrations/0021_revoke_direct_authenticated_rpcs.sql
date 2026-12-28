-- =============================================================================
-- Migration 0021: Revoke Direct `authenticated` RPCs (Step 2: Contract)
-- =============================================================================
-- Run ONLY AFTER the updated Next.js deployment (which invokes the
-- `service_role`-only `*_as_user()` wrappers added in migration 0020) is live.
-- Closes the direct PostgREST RPC bypass of API-layer MFA enrollment, step-up
-- reverification, deletion grace-period, and rate-limit checks (VULN-001).
-- =============================================================================

revoke all on function public.dms_configure(jsonb, uuid[], jsonb, text) from public, anon, authenticated;
revoke all on function public.dms_pause(text) from public, anon, authenticated;
revoke all on function public.dms_resume(text) from public, anon, authenticated;
revoke all on function public.dms_disable(text) from public, anon, authenticated;
revoke all on function public.dms_check_in(text) from public, anon, authenticated;
revoke all on function public.dms_cancel_escalation(text) from public, anon, authenticated;
revoke all on function public.ea_configure_contact(uuid, jsonb, public.ea_on_timeout, integer, integer, integer, text) from public, anon, authenticated;
revoke all on function public.ea_update_contact(uuid, jsonb, public.ea_on_timeout, integer, integer, integer, text) from public, anon, authenticated;
revoke all on function public.ea_remove_contact(uuid, text) from public, anon, authenticated;
revoke all on function public.ea_decide_request(uuid, text, text) from public, anon, authenticated;
revoke all on function public.ea_revoke(uuid, text) from public, anon, authenticated;
revoke all on function public.confirm_ai_draft(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.issue_access_token(uuid, jsonb, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.issue_document_share_token(uuid, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.resend_access_token(uuid, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.set_encrypted_fields(text, uuid, jsonb, text) from public, anon, authenticated;
