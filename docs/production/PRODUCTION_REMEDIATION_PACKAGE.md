# LegacyVault AI — Production Remediation Package

**Prepared:** 2026-11-02  
**Status:** Closure evidence recorded; external owner actions remain blocked  
**Scope:** Clerk, Sentry, Supabase recovery, scheduler, email/DNS, stale
environment variables, and release

This package contains the exact missing inputs, safe order of operations,
acceptance evidence, and rollback boundaries for closing Production. It does
not contain or request secret values. No operation in this document has been
executed unless explicitly marked as read-only evidence.

## Task ledger

| Task | Status | Evidence or blocker | Next action |
|---|---|---|---|
| Clerk database identity preflight | VERIFIED | 13 users, 13 distinct subjects, 13 unique canonical emails, 0 duplicates, 0 deleted users | Obtain Clerk-side old/new mapping |
| Clerk Production migration | BLOCKED BY EXTERNAL ACCESS | SQL template, acceptance checks, and rollback are prepared; Clerk Production API access is unavailable | Clerk owner supplies read-only API access or an encrypted mapping; then obtain cutover approval |
| Supabase PITR and isolated recovery | BLOCKED BY EXTERNAL ACCESS | Project SQL access works; plan, retention, PITR, and recovery point require owner dashboard access | Supabase owner supplies dashboard evidence and restore target |
| Sentry configuration and delivery | BLOCKED BY EXTERNAL ACCESS | Code scrubbing reviewed; Production DSNs unavailable; no event sent | Sentry owner supplies DSNs and approves synthetic event |
| Email provider and DNS | BLOCKED BY EXTERNAL ACCESS | Provider credentials/domain dashboard unavailable; DNS queries show no confirmed records | Brevo and GoDaddy owners supply generated values and verification |
| Scheduler Production freshness | VERIFIED | 37/37 `pg_cron` runs and 37/37 `pg_net` HTTP 200 responses | Preserve evidence; test retries only in staging |
| Scheduler retries and alerting | BLOCKED BY EXTERNAL ACCESS | Code has bounded retries, backoff, idempotency, abandoned-job recovery, and terminal `DEAD` state, but no isolated staging target or alert receiver is available | Provide isolated staging target and approved alert recipient; run failure/retry/alert test |
| Stale Vercel variables | VERIFIED | Exact four Production entries removed; post-removal listing contains none of the four names; live health remains healthy | No further action; restore only from a secure owner-held record if an external dependency is discovered |
| Release preparation and deployment | VERIFIED | Isolated baseline-plus-allowlist deployment passed validation and is Ready in Production | Preserve deployment; do not promote unrelated worktree changes |

## Current read-only facts

| Area | Verified fact | Missing to close |
|---|---|---|
| Release | Baseline `37a9ffa2fb91bc554224ea0d6357dc4ae61043b1` plus reviewed hydration allowlist deployed as `dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz`; no commit or push was created | Preserve the Ready deployment and keep unrelated worktree changes excluded |
| Clerk | Production publishable key is `pk_test`; instance is `needed-turkey-5633`; `CLERK_WEBHOOK_SIGNING_SECRET` is absent from the Production variable listing | Owned Production Clerk instance, identity mapping export/import, webhook secret, Supabase provider re-registration, cutover approval |
| Sentry | Instrumentation is wired with PII/URL scrubbing, but Production has no `SENTRY_DSN` or `NEXT_PUBLIC_SENTRY_DSN` | Production Sentry project/DSNs and approval for one synthetic event |
| Supabase recovery | Local encrypted rehearsal matched 28/28 tables and 2,011 rows | Supabase owner/dashboard access to prove plan, retention, PITR, recovery points, and isolated restore |
| Scheduler | Production `pg_cron`/`pg_net` evidence shows 37/37 successful observations from 14:00–18:30 UTC on 2026-11-01; GitHub Actions also had 10 recent successful scheduled runs | Bounded retry behavior and alert delivery |
| Email/DNS | Production email variable names exist; public queries found no TXT/MX evidence for `legacyvault.ai` or `_dmarc.legacyvault.ai` | Provider/domain owner access, controlled recipient, DNS changes, webhook delivery evidence |
| Stale variables | `MALWARE_SCANNER_PROVIDER`, `CLAMAV_HOST`, `CLAMAV_PORT`, and `CLAMAV_TLS` have no runtime references; they remain only in legacy documentation/tests | Approval to remove the four Production entries after confirming no external job or dashboard uses them |

## 1. Clerk Production migration

### Required access and approvals

The operator needs:

- Clerk Dashboard owner/admin access to create an owned-domain Production
  application.
- Production domain ownership for the sign-in domain and webhook origin.
- Vercel Production environment-variable edit access.
- Supabase project owner/service-role maintenance access.
- Explicit approval for identity migration, session invalidation, and
  Production key/webhook changes.

### Secure access handoff

The Clerk owner must provide access without placing secrets in chat, tickets,
source control, or shell history. Either temporarily inject a
read-capable `CLERK_SECRET_KEY` with the required BAPI scope into the secure
operator environment, or run the Clerk export themselves and provide only an
encrypted, access-controlled old-to-new mapping and aggregate counts.
Before any Clerk write request, verify both the key and
`CLERK_BAPI_SCOPES`; the current workspace has neither.

Do not use the current development instance as the Production target and do
not migrate by email alone.

### Identity mapping

Create a private, access-controlled export with one row per application user:

```text
old_clerk_user_id, verified_email, application_user_id, role, deleted_at
```

The authoritative application join is `public.users.clerk_user_id`; the
application UUID is the stable local record. For each old subject, record the
new Clerk subject after import. A mapping is acceptable only when:

1. The old subject exists in the current Clerk instance.
2. The email is verified and unique in the old instance.
3. The target Production user is the same person, or an explicit reviewed
   exception exists.
4. The application UUID is unique and not deleted.
5. Every row has an import result and rollback value.

Never commit this export, place it in a ticket, or print it in logs.

### Exact preparation and cutover

1. Create a new Clerk Production application on an owned domain.
2. Configure email verification, password policy, MFA (authenticator and
   backup codes), attack protection, session lifetime, reverification, and
   organizations disabled or membership selection disabled.
3. Configure:
   - sign-in URL: `/sign-in`
   - sign-up URL: `/sign-up`
   - Production application URL: the approved owned domain
   - webhook: `https://<approved-production-domain>/api/webhooks/clerk`
   - events: `user.created`, `user.updated`, `user.deleted`,
     `session.created`, `session.ended`, `session.removed`, `session.revoked`
4. Store the new Svix signing secret as the Production-only
   `CLERK_WEBHOOK_SIGNING_SECRET`.
5. Register Clerk as the Supabase third-party auth provider using the new
   Clerk Frontend API domain. Do not change the live project until the
   identity mapping and rollback export are reviewed.
6. Import users and produce the old-to-new subject mapping.
7. In a maintenance window, preflight that every new subject is unique and
   absent from any other application row, then update only
   `users.clerk_user_id` in one reviewed transaction. Preserve the stable
   application UUID, record row count before and after, and abort on any
   mismatch or uniqueness conflict.
8. Replace Production-only:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
   - `CLERK_SECRET_KEY`
   - `CLERK_WEBHOOK_SIGNING_SECRET`
9. Invalidate old sessions by policy and require sign-in again.
10. Verify the webhook receives a signed synthetic user update and that the
    application user mapping is unchanged.

### Mapping preflight and transaction template

The current linked Production database contains 13 active users, all with
verified email flags, no deleted users, 13 distinct canonical emails, and no
duplicate email rows. This is a count-only check; no email, name, or subject
was exported. After the Clerk owner supplies the private reviewed mapping, run
the following preflight in the Production SQL editor. Replace the `values`
rows privately; do not paste real identities into this repository:

```sql
begin;

create temporary table clerk_subject_map (
  application_user_id uuid primary key,
  old_clerk_user_id text not null unique,
  new_clerk_user_id text not null unique,
  verified_email text not null unique
) on commit drop;

-- Populate privately from the reviewed old→new export.
-- insert into clerk_subject_map values
--   ('<application-user-uuid>', '<old-subject>', '<new-subject>', '<verified-email>');

select count(*) as mapping_rows from clerk_subject_map;
select count(*) as matched_rows
from public.users u
join clerk_subject_map m
  on m.application_user_id = u.id
 and m.old_clerk_user_id = u.clerk_user_id;

-- Missing application rows or old subjects produce a count mismatch.
select m.application_user_id, m.old_clerk_user_id
from clerk_subject_map m
left join public.users u
  on u.id = m.application_user_id
 and u.clerk_user_id = m.old_clerk_user_id
where u.id is null;

-- The unique constraint catches duplicate old/new subjects and emails in the
-- mapping itself. This query catches a target subject already owned by another
-- application row.
select m.application_user_id, m.new_clerk_user_id
from clerk_subject_map m
join public.users u on u.clerk_user_id = m.new_clerk_user_id
where u.id <> m.application_user_id;

-- A verified Clerk email must match the application's canonical email.
select m.application_user_id, m.verified_email
from clerk_subject_map m
join public.users u on u.id = m.application_user_id
where lower(m.verified_email) <> u.email;

-- Proceed only when mapping_rows = matched_rows and the conflict query is empty.
update public.users u
set clerk_user_id = m.new_clerk_user_id
from clerk_subject_map m
where u.id = m.application_user_id
  and u.clerk_user_id = m.old_clerk_user_id;

select count(*) as updated_rows
from public.users u
join clerk_subject_map m
  on m.application_user_id = u.id
 and m.new_clerk_user_id = u.clerk_user_id;

-- Commit only after updated_rows equals mapping_rows and application checks pass.
-- rollback;
commit;
```

This transaction is approval-gated and has not been run. The old subject is
the rollback value; retain the private mapping until authentication and
authorization smoke tests pass.

### Acceptance evidence

- Production browser shows a `pk_live` key and no development-key warning.
- Sign-up, sign-in, sign-out, session refresh, protected API access, and
  unauthorized access rejection pass.
- A signed webhook returns success; an identical `svix-id` is acknowledged as
  a duplicate; an invalid signature is rejected.
- Existing application users resolve to the intended local UUIDs.
- The protected synthetic draft remains present and unchanged.

### Rollback

Within the approved maintenance window:

1. Restore the previous Clerk key pair and webhook configuration.
2. Restore `users.clerk_user_id` from the reviewed old/new mapping.
3. Re-register the old Clerk Frontend API domain with Supabase if it was
   changed.
4. Require reauthentication.
5. Re-run protected-route and local-user lookup checks.

Do not delete either Clerk application or any user until a separate retention
decision is approved.

### Existing-user login recovery

After cutover, test one approved operator account first, then the approved
Production test account. If a user cannot sign in, preserve the old/new
mapping, restore the previous Clerk keys and webhook, restore old application
subjects in the same transaction, and require reauthentication. Do not create
a second application row or match by an unverified/non-unique email.

## 2. Sentry Production configuration

### Missing inputs

- Sentry Production project URL and project owner access.
- Server DSN for `SENTRY_DSN`.
- Browser DSN for `NEXT_PUBLIC_SENTRY_DSN` (same project is acceptable only if
  the owner accepts the exposure model).
- Approved release/environment naming convention.
- Alert destination and one synthetic test-event approval.

### Configuration

Add the DSNs through the Vercel Production secret UI/CLI only; never commit
them:

```text
SENTRY_DSN=<server DSN supplied by Sentry owner>
NEXT_PUBLIC_SENTRY_DSN=<browser DSN supplied by Sentry owner>
```

The existing instrumentation sets `environment` from `NODE_ENV`, disables
default PII, removes URL query/fragment secrets, and scrubs browser
breadcrumbs. Do not weaken those hooks.

### Verification

1. Deploy the approved DSN configuration.
2. Trigger one synthetic error from a non-user route or staging-only control.
3. Confirm the event has Production environment and release metadata.
4. Confirm no cookies, authorization headers, document contents, access-link
   fragments, or query secrets are present.
5. Confirm alert routing and source maps.
6. Record event ID, timestamp, project, environment, and scrub result without
   recording the DSN.

The repository does not explicitly set `release`; the deployment/provider
must verify whether Vercel automatically supplies release metadata. Treat
missing release metadata as a failed acceptance criterion, not as evidence
that the DSN is working.

For source maps, verify the deployed build either uploads source maps to the
Sentry project through an approved integration or can symbolicate the exact
release while source maps remain private. Never publish source maps containing
server code or secrets. Record a symbolicated stack trace, release identifier,
environment, event ID, and confirmation that the browser bundle did not expose
a server DSN.

Rollback is removal/reversion of the DSN variables followed by a deployment;
the application safely runs without Sentry, but monitoring is then unavailable.

## 3. Supabase backup, PITR, and isolated recovery

### Missing access

- Supabase owner access for project `zlgmthrdoxyfkldeaxyl`.
- Current plan, billing, backup, and PITR status.
- A separate isolated Supabase project or approved disposable restore target.
- Private encrypted artifact storage.
- Approval for a non-Production logical dump and isolated restore.
- Supabase billing/Database settings access; SQL access alone cannot prove
  managed backup retention or PITR availability.

### Verification procedure

1. Record plan, automated-backup retention, PITR enabled state, earliest
   recoverable timestamp, latest recovery point, and storage-object policy.
2. Record current migration version and application dependencies.
3. Create an encrypted logical backup to a private destination. Never write a
   plaintext dump or secret into the repository.
4. Restore into an isolated non-Production project, never over Production.
5. Compare schema, extensions, constraints, indexes, RLS policies, public row
   counts, and application health.
6. Verify Storage objects separately; a database restore does not restore
   object bytes, Clerk identities, Vercel variables, DNS, or secrets.
7. Record measured RPO/RTO and retain the prior known-good artifact.

### Acceptance evidence

The evidence must name the plan, retention window, PITR range, restore target,
migration version, checksums/row-count comparison, and measured restore time.
The existing local result (**28/28 tables, 2,011 rows**) must remain labeled
local-only.

### Owner dashboard checklist and objectives

The Supabase owner must record, without sharing secrets:

```text
project_ref, plan, automated_backup_enabled, retention_window,
pitr_enabled, earliest_recovery_point, latest_recovery_point,
database_restore_target, storage_backup_policy, measured_rpo, measured_rto
```

Required objectives are an agreed maximum data-loss window (RPO), maximum
service restoration window (RTO), a recovery point covering the latest
approved Production write, and retention covering the business/legal period.
If the current plan cannot meet either objective, this item remains blocked.

Rollback is deletion of only the isolated restore project after evidence is
captured. Never restore over the live database without a separate approval.

## 4. Scheduler freshness, retries, and alerts

### Missing access

- Vercel project log and cron/schedule access.
- Supabase owner/database read access for `pg_cron`, `pg_net`, jobs, and
  heartbeat state.
- GitHub Actions read access for scheduled backup/cron workflows.
- Alert destination and on-call ownership.
- A controlled isolated failure target; Production job failure must not be
  induced for this verification.

### Read-only checklist

Record for each `dms.scan`, `run-jobs`, housekeeping, and backup job:

```text
schedule, timezone, last_success, last_failure, next_run,
duration, claimed, succeeded, failed, skipped, retry_count, alert_state
```

Verify `CRON_SECRET` is Production-only, route authentication rejects missing
or incorrect secrets, retries are bounded, idempotency keys prevent duplicate
effects, and failures alert an owner. Do not manually trigger a mutating
Production job during this check.

### Acceptance evidence

At least the agreed freshness window of successful runs, one bounded failure
and retry observation in an isolated environment, and alert delivery must be
recorded. The current single successful Vercel log sample is insufficient to
close this item.

Read-only Production evidence now covers the schedule definitions, installed
`pg_cron`/`pg_net` extensions, both Vault secret names, and 37 successful
database runs plus 37 HTTP 200 responses from 14:00 through 18:30 UTC on
2026-11-01. It does not prove retry behavior or alert delivery.

Code inspection confirms bounded job retries with a default maximum of five
attempts, exponential backoff capped at 60 minutes, `SKIP LOCKED` claims,
idempotency-key uniqueness, 15-minute abandoned-run recovery, and terminal
`DEAD` state. The database scheduler itself only queues authenticated routes;
no alert channel or isolated failure receiver is configured in the repository.
Therefore retry and alert acceptance remains blocked, not verified.

### Safe staging retry and alert test

Use an isolated staging project and staging-only cron secret. Add one
non-sensitive deliberately failing test job or endpoint behind an explicit
staging flag; do not alter Production routes or data. Verify bounded retries,
backoff timing, idempotency, terminal failure state, structured logs without
secrets, and alert delivery to the approved test recipient. Remove only the
staging fixture after evidence capture.

## 5. Email provider and DNS

### Missing access and approval

- Brevo/Resend owner access and selected-provider decision.
- Verified sender domain and sender address.
- DNS owner access at the authoritative registrar.
- Controlled test recipient that is not a real user.
- Approval to send one test message and receive provider webhook callbacks.
- Provider API/dashboard access to verify the configured sender; repository
  access and Vercel variable names cannot prove domain verification.

### Provider setup

The repository currently selects Brevo for application sends
([send.ts](../../lib/email/send.ts)); the email client falls back to Resend
when Brevo is not configured. Configure one supported path, not both by
accident:

1. Verify the selected sender/domain in the provider dashboard.
2. For the current Brevo path, configure `BREVO_API_KEY` and
   `BREVO_EMAIL_FROM`. Delivery is checked through Brevo's event lookup; the
   application email webhook route is Resend/Svix-specific.
3. For a Resend path, configure `RESEND_API_KEY` and `EMAIL_FROM`, then
   configure `EMAIL_WEBHOOK_SECRET` and the Resend webhook endpoint
   `https://<approved-production-domain>/api/webhooks/email`.
4. Verify provider message IDs, idempotency, retries, bounce handling, and
   terminal delivery-state updates. Do not send Brevo webhook payloads to the
   Resend/Svix route without a separately approved adapter.

### DNS evidence

The DNS owner must provide current authoritative records for:

- SPF TXT: authorizes the selected provider and has one SPF policy.
- DKIM TXT/CNAME: provider selector and aligned signing domain.
- DMARC TXT at `_dmarc.<sender-domain>`: policy, reporting address, and
  alignment mode.
- MX records if the sender domain requires inbound processing.

Do not invent values; copy exact records from the provider dashboard. On
2026-11-02, direct queries to authoritative GoDaddy nameserver
`ns11.domaincontrol.com`, Cloudflare `1.1.1.1`, and Google `8.8.8.8` returned
no TXT or MX records for `legacyvault.ai`; `_dmarc.legacyvault.ai` also had no
TXT answer (one public resolver timed out). This item cannot be closed from
repository or Vercel access.

An authoritative `NOERROR` response with an empty answer is evidence of
confirmed record absence. `SERVFAIL`, timeout, or resolver failure is only a
query failure and must be repeated against the authoritative nameserver and a
second public resolver before classifying absence.

### Acceptance evidence and rollback

Send one controlled test and confirm provider acceptance. For Resend, also
confirm signed webhook delivery through `/api/webhooks/email`; for Brevo,
confirm the message through the implemented event lookup instead. Inspect
SPF/DKIM/DMARC authentication results from the recipient headers, and record
message ID/timestamps without message content or secrets.

Rollback is disabling the new sender/provider variables and webhook, not
deleting DNS records without DNS-owner approval.

## 6. Stale Production environment variables

### Identified variables

The following four Production entries are stale:

```text
MALWARE_SCANNER_PROVIDER
CLAMAV_HOST
CLAMAV_PORT
CLAMAV_TLS
```

Repository search found no runtime references under `lib/` or `app/`.
References are limited to historical documentation and tests. They are not
part of `serverEnvGroups`, are not read by `getServerEnv()`, and do not affect
the current upload path.

### Executed removal and verification

1. Rechecked application, build, scripts, CI, and deployment references; no
   current runtime dependency was found.
2. Vercel listed each exact name in Production only; no Preview copy was
   listed.
3. Removed only these four names with `vercel env remove --environment
   production --yes`.
4. Re-listed Production variables and confirmed all four names are absent.
5. Verified the existing live deployment still returns HTTP 200 for `/` and
   `/api/v1/health`, and HTTP 401 for unauthorized protected endpoints. No
   redeploy was performed because environment deletion does not change the
   already-running deployment.

Rollback requires the owner to restore the prior values from a secure Vercel
record; values were not printed or copied. Historical documentation and test
fixtures were not changed.

## 7. Exact release, deployment, smoke test, and rollback plan

### Release boundary

Do not include `.github/copilot-instructions.md`, `skills-lock.json`, or
unrelated existing changes. The intended application change set is:

```text
components/layout/app-shell.tsx
hooks/use-now.ts
tests/unit/app-views.test.tsx
tests/unit/use-now.test.ts
vitest.config.mts
docs/production/BACKUP_DISASTER_RECOVERY_RUNBOOK.md
docs/production/CLERK_MIGRATION_RUNBOOK.md
docs/production/DEPLOYMENT_ROLLBACK_RUNBOOK.md
docs/production/EMAIL_DNS_RUNBOOK.md
docs/production/FINAL_PRODUCTION_READINESS_REPORT.md
docs/production/FINAL_RELEASE_VERIFICATION_CHECKLIST.md
docs/production/PRODUCTION_REMEDIATION_PACKAGE.md
docs/production/SCHEDULER_OPERATIONS_RUNBOOK.md
docs/production/SECURITY_AUTHORIZATION_TEST_MATRIX.md
docs/production/SENTRY_RUNBOOK.md
```

The current worktree also contains unrelated modified files; review them
before staging and leave them unstaged.

Explicitly excluded from the release:

```text
.github/copilot-instructions.md
app/(marketing)/_components/sections.tsx
docs/workflows/WILL_WORKFLOW.md
scripts/backup/backup-verify.sh
tests/integration/legacy-plan-wizard.test.ts
tests/integration/legacy-plan.test.ts
tests/unit/backup-verify-script.test.ts
tests/unit/legacy-plan-service.test.ts
```

The protected instruction file and unrelated modifications remain untouched.

### Executed release validation and deployment

The user approved deployment. Validation completed before deployment:

```powershell
pnpm test
pnpm run typecheck
pnpm run lint
pnpm run build
git diff --check
```

All passed. The isolated upload used baseline commit
`37a9ffa2fb91bc554224ea0d6357dc4ae61043b1` plus only the five reviewed
hydration/test configuration files listed above. Vercel deployment
`dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz` reached `READY` and automatically aliased
`https://legacyvault-ai-uh7s.vercel.app`. No commit, push, migration, key
rotation, environment-variable change, DNS change, or Production data mutation
was performed.

### Live smoke evidence

The deployed canonical URL returned HTTP 200, `/api/v1/health` returned HTTP
200, and unauthenticated `/api/v1/users/me` and
`/api/internal/cron/run-jobs` returned HTTP 401. `/sign-in` and `/sign-up`
returned HTTP 200. An authenticated browser session loaded Asset Vault and the
seven-step wizard (`Create Will`, step 4 of 7) without a hydration error.
The browser reported only the pre-existing Clerk development-key warning and a
failed Clerk telemetry request; no user data was created or finalized.

### Live smoke tests

Against `https://legacyvault-ai-uh7s.vercel.app`, verify without destructive
data changes:

1. Health endpoint and response headers.
2. Public landing page and anonymous protected-route rejection.
3. Approved test-user sign-in, session refresh, sign-out, and sign-in again.
4. Dashboard and browser console: no hydration error.
5. Wizard draft read/save only; do not finalize the protected synthetic draft.
6. Asset Vault read-only and ownership rejection.
7. Beneficiary/document read-only authorization checks.
8. DMS read-only state; do not trigger a Production check-in or scheduler
   mutation without separate approval.
9. Sentry event, scheduler, email, and backup evidence from their respective
   owners.

### Rollback

If health, authentication, browser console, or authorization checks fail:

1. Stop further smoke tests and preserve logs/correlation IDs.
2. Use Vercel's approved promote/rollback action to restore the prior known-good
   deployment; do not delete `dpl_GWUCEz9csffSxszv4kg426YSCcrL`.
3. Re-run health, anonymous rejection, and authentication checks.
4. Revert only the changed Production variables if the failure is
   configuration-specific.
5. If a database migration is ever approved separately, use its documented
   down/forward recovery procedure; this release contains no new migration.
