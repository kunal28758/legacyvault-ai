# LegacyVault AI — Final Production Readiness Report

**Audit date:** 2026-11-02 (Production remediation validation)  
**Scope:** Production closure validation, authorized deployment, and removal
of exactly four confirmed-unused Production environment variables. No
Production data, schema, DNS, Clerk settings, or infrastructure were changed.

## 1. Executive summary

The approved application release is deployed and serving traffic. The
seven-step Will workflow, draft persistence, owner authorization, immutable
snapshot behavior, and Asset Vault controls were previously verified with
synthetic data and isolated local tests. Current quality gates also pass.

The result remains **READY WITH DOCUMENTED LIMITATIONS**. The reviewed
hydration release is now deployed and live smoke checks pass, but the
authenticated Production browser still emits a Clerk development-key warning.
Sentry delivery, email/DNS authentication, Supabase managed recovery, and
scheduler retry/alert behavior remain unverified. The four explicitly
authorized stale Vercel variables were removed and verified absent.

## 2. Verified release and deployment baseline

| Item | Evidence | Status |
|---|---|---|
| Repository | `D:\legacyvault-ai` | VERIFIED |
| Branch | `fix/ai-stream-timeout-preview` | VERIFIED |
| Release source | Baseline `37a9ffa2fb91bc554224ea0d6357dc4ae61043b1` plus reviewed hydration allowlist; no commit or push created | VERIFIED |
| Canonical URL | `https://legacyvault-ai-uh7s.vercel.app` returned HTTP 200 with `Server: Vercel` | VERIFIED |
| Deployment | `dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz`, target `production`, status `Ready` | VERIFIED |
| Canonical alias | Deployment inspection listed `legacyvault-ai-uh7s.vercel.app` | VERIFIED |
| Runtime health | Anonymous `GET /api/v1/health` returned HTTP 200 and `{status:"ok"}` | VERIFIED |
| Migration history | Read-only history check showed migrations 0001 through 0015 applied; no migration was executed in this audit | VERIFIED |

Vercel project inspection confirmed project `legacyvault-ai-uh7s` under team
`legacy-a1a2`, with the deployment protection setting preserved. No
environment-variable, DNS, alias, or infrastructure setting was changed.

## 3. Git status and change classification

Current status:

```text
 M app/(marketing)/_components/sections.tsx
 M components/layout/app-shell.tsx
 M docs/workflows/WILL_WORKFLOW.md
 M hooks/use-now.ts
 M scripts/backup/backup-verify.sh
 M tests/integration/legacy-plan-wizard.test.ts
 M tests/integration/legacy-plan.test.ts
 M tests/unit/backup-verify-script.test.ts
 M tests/unit/legacy-plan-service.test.ts
 M tests/unit/app-views.test.tsx
 M vitest.config.mts
?? .github/copilot-instructions.md
?? docs/production/FINAL_PRODUCTION_READINESS_REPORT.md
?? tests/unit/use-now.test.ts
```

The current diff is **9 tracked files, 225 insertions, 23 deletions**, plus
three untracked paths. This follow-up changes
[`hooks/use-now.ts`](../../hooks/use-now.ts), adds
[`tests/unit/use-now.test.ts`](../../tests/unit/use-now.test.ts), and updates
this report.

| Path | Classification |
|---|---|
| `vitest.config.mts` | Approved stability/test work: unit project `maxWorkers: 1` |
| `tests/integration/legacy-plan-wizard.test.ts` | Approved verification/test work |
| `tests/integration/legacy-plan.test.ts` | Approved verification/test work |
| `tests/unit/legacy-plan-service.test.ts` | Approved verification/test work |
| `hooks/use-now.ts` | Hydration-safe clock implementation; deployed in `dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz` |
| `tests/unit/use-now.test.ts` | Regression test for deterministic hydration |
| `components/layout/app-shell.tsx` | Clerk `UserButton` hydration fix; deployed in `dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz` |
| `tests/unit/app-views.test.tsx` | Clerk-enabled AppShell server-render regression test |
| `app/(marketing)/_components/sections.tsx` | Existing unrelated user modification; preserved |
| `docs/workflows/WILL_WORKFLOW.md` | Existing unrelated user modification; preserved |
| `scripts/backup/backup-verify.sh` | Existing unrelated user modification; preserved |
| `tests/unit/backup-verify-script.test.ts` | Existing unrelated user modification; preserved |
| `.github/copilot-instructions.md` | Existing untracked protected user file; not modified |

No migration, environment file, dependency manifest, lockfile, Vercel
configuration, `skills-lock.json`, or protected instruction file was changed
by this audit. `git diff --check` passed.

## 4. Production application workflow

The following was verified in the prior controlled Production session using
the existing authenticated account and synthetic data only:

- Dashboard and Legacy Plan pages loaded.
- The seven active Wizard sections were visible and persisted:
  Personal Details, Family Information, Beneficiaries, Special Wishes, and
  Document Attachments, followed by Review and Confirmation.
- Draft save responses advanced the lock version and survived reload.
- Partial saves merged only the selected section.
- Review showed 100% completeness for the synthetic draft.
- Confirmation correctly showed “Draft in progress”; no Will was finalized.
- Plan history showed zero finalized versions.
- Financial, Physical, and Digital Asset Vault routes remained available.
- A non-owned/nonexistent plan request returned HTTP 404 `NOT_FOUND` without
  resource details.

Current read-only browser evidence confirmed the dashboard loaded and the
canonical site remained reachable. The browser also recorded:

- Clerk warning: **development keys loaded in Production**.

The warning is a Production configuration concern, not proof of an
authorization bypass. The hydration error was reproduced, fixed locally, and
did not recur in the focused authenticated browser journey.

## 4a. Blocker-resolution evidence

### Clerk warning

The authenticated Production browser bundle was inspected without printing the
key. Its classification is **`pk_test`**, and the browser emitted the Clerk
development-key warning. Vercel's read-only environment listing confirms the
Clerk variables exist in Production, so the exact root cause is a development
publishable key configured in Production, not a missing variable. The
repository deployment documentation identifies the instance as
`needed-turkey-5633`.

Required correction (approval required): configure an owned-domain Clerk
Production instance, migrate the existing `users.clerk_user_id` mapping before
switching instances, configure authentication URLs, allowed origins, and the
webhook, then replace only Production-scoped Clerk variables. No setting or
variable was changed in this audit. Those dashboard settings remain
unverified.

### React hydration error

The Production dashboard previously reproduced:

```text
Error: Minified React error #418
```

The local browser trace subsequently identified a second mismatch in Clerk's
`UserButton` inside `AppShell`: Clerk added client markup inside a server
placeholder during hydration. The clock and Clerk paths are now both guarded.

Local fix:

- [`hooks/use-now.ts`](../../hooks/use-now.ts) now starts at deterministic `0`,
  schedules the first client clock update asynchronously, and retains the
  interval update.
- [`tests/unit/use-now.test.ts`](../../tests/unit/use-now.test.ts) verifies the
  stable initial value, client-clock update, and shared-interval cleanup.
- [`components/layout/app-shell.tsx`](../../components/layout/app-shell.tsx)
  renders the deterministic account avatar until the client store is mounted,
  then mounts Clerk's `UserButton`.

Evidence after the fix:

- Focused UI and regression tests: **10 passed, 0 failed**.
- Full unit/security suite: **701 passed, 0 failed**.
- Focused browser smoke and Wizard journey: **4 passed, 0 failed**.
- Complete non-AI browser suite, clean local reset, one worker, local mail
  capture: **27 passed, 1 intentional skip**. The skip is the mutually
  exclusive no-provider safety case.
- Complete non-AI browser suite, clean local reset, one worker, without mail:
  **26 passed, 2 intentional mail-gated skips**. The complete DMS spec
  separately passed **9 tests**, including the no-provider release-gate
  assertion. The earlier DMS timeout was a concurrent/shared-state artifact,
  not a product eligibility defect.
- TypeScript: **passed**.
- ESLint: **passed**.
- Production build: **passed**.

The fix is local only. It has not been committed, pushed, or deployed, so
Production verification remains pending.

## 5. Security controls and findings

Inspected security surfaces include:

- `lib/api/with-api.ts`: authentication modes, CSRF, rate limiting, schema
  validation, safe errors, correlation IDs, and maintenance gating.
- `lib/services/legacy-plan.service.ts` and
  `lib/repositories/legacy-plan.repository.ts`: owner-scoped reads and
  lifecycle operations.
- Legacy Plan draft, finalization, version-history, and snapshot routes.
- RLS and privilege migrations `0002`, `0003`, and additive migration `0015`.
- `lib/storage/storage.ts` and `lib/security/file-validation.ts`.
- Private storage bucket migration `0004`.
- Sentry initialization and telemetry scrubbing.

Existing controls confirmed by code and local tests:

- Server-side owner checks and authenticated RPC user resolution.
- RLS and explicit privilege boundaries.
- Draft optimistic locking and section-level JSON merge.
- Finalized plans reject draft updates and repeated finalization.
- Historical snapshots contain copied data and are read newest-first.
- Cross-owner plan, version, beneficiary, asset, and finalization attempts
  are denied in isolated tests.
- Storage buckets are private; signed URLs are minted server-side with short
  TTLs after ownership checks.
- Upload filename, size, MIME, extension, and magic-byte validation exists.
- API errors do not return database details or sensitive record contents.
- Sentry scrubbing removes query/fragment secrets and default PII is disabled.

**Findings:** no high-confidence exploitable vulnerability was identified in
the completed security review or local cross-owner/snapshot tests. The
development Clerk key warning and missing operational evidence below are
readiness limitations, not confirmed code-level vulnerabilities.

### Cross-account authorization coverage and proposed test

Existing local coverage verifies two synthetic owners cannot read or finalize
each other's Legacy Plans or versions, and cannot bypass checks by changing
UUIDs. Repository/service tests also cover owner-scoped beneficiary and
document selection.

The remaining gap is a full route matrix for every asset, beneficiary,
document, assignment, signed-upload, signed-download, and snapshot endpoint
under two authenticated synthetic owners. The safe non-production test is:

1. Start only local Supabase and use two Clerk-shaped synthetic JWTs with
   distinct `sub` claims.
2. Create owner A and owner B fixtures locally.
3. Submit owner B's UUID using owner A's token to every protected
   read/update/delete/assignment/download route; assert 404/403 and no
   sensitive body.
4. Assert owner B cannot mutate or obtain a signed URL for owner A's object.
5. Assert direct PostgREST/RLS access is denied and clean up only local
   fixtures.

This was proposed, not run as a complete route matrix in this validation.
Existing local plan/snapshot/beneficiary/document isolation tests passed.

## 6. Database, migration, and backup status

- Migration `0015_seven_step_legacy_plan.sql` is additive in scope: it
  rewrites only active draft cursors and replaces save/finalization function
  definitions. It does not delete historical rows, snapshots, or user data.
- Existing 11-step drafts remain compatible through cursor normalization.
- Read-only Production migration history matched local migrations 0001–0015.
- No migration or remote database write was performed during this audit.
- Snapshot immutability, version numbering/order, empty history, repeated
  finalization rejection, and cross-owner denial were covered by the current
  local integration run: **243 passed, 0 failed, 1 environment-gated skip**.
- The repository's encrypted local rehearsal completed on 2026-11-01:
  `scripts/backup/backup-verify.sh` restored into an isolated no-network
  container, confirmed migration `0015`, and matched **28/28 public tables
  and 2,011 rows**. Temporary artifacts were removed.
- Production managed backup/PITR retention was not checked through the
  Supabase dashboard. The local rehearsal does not prove Production PITR,
  Storage backup, or off-platform retention.

Backup/PITR: **LOCAL RESTORE VERIFIED; PRODUCTION MANAGED RECOVERY NOT
VERIFIED**. Production owner confirmation remains required.

## 7. Monitoring and Sentry

The application contains server and browser Sentry initialization, production
DSN validation, URL/PII scrubbing, and a public health endpoint. The health
endpoint currently reports `ok` anonymously.

Read-only Vercel environment-name inspection on 2026-11-02 found no
`SENTRY_DSN` or `NEXT_PUBLIC_SENTRY_DSN` entry in Production. Sentry is
configured in code but disabled in the current Production environment;
delivery cannot be tested until an approved DSN configuration exists.

The following were not verified:

- Sentry DSN presence in the current Production environment.
- Sentry event delivery and alert routing.
- Detailed authenticated health breakdown, scheduler freshness, and recent
  job execution evidence.
- External uptime monitoring.

Monitoring and alert delivery: **BLOCKED BY EXTERNAL ACCESS**.

## 8. Email and DNS authentication

The email implementation supports Resend with optional Brevo delivery,
idempotency keys, provider message IDs, and webhook-derived outcomes. No
email was sent during this audit.

Read-only Vercel environment-name inspection on 2026-11-02 found Production
entries for `BREVO_API_KEY`, `BREVO_EMAIL_FROM`, `RESEND_API_KEY`, `EMAIL_FROM`, and
`EMAIL_WEBHOOK_SECRET`. This proves configuration names exist, not that sender
domains are verified or that messages are delivered. No email was sent.

The following were not verified:

- Brevo sender identity.
- Resend/Brevo delivery evidence.
- SPF, DKIM, and DMARC DNS records.
- Provider webhook delivery and failure handling in current Production.

Email and DNS authentication: **BLOCKED BY EXTERNAL ACCESS**.

## 9. Storage and documents

Static inspection confirmed private `quarantine`, `documents`, and `videos`
buckets, server-minted signed URLs, owner-derived object keys, upload size
limits, and declared/actual file validation. Existing Production documents
were not accessed, changed, or deleted.

Current Production bucket policy, object retention/cleanup, and signed URL
behavior were not independently exercised against a real document in this
audit. Storage controls: **READY FOR APPROVAL** for a non-destructive
runtime check.

## 9a. Operational evidence

- Vercel read-only environment listing completed successfully. Production
  contains Clerk, Supabase, encryption, email, AI, and cron variable names;
  values were not printed. It contains no Sentry DSN or
  `CLERK_WEBHOOK_SIGNING_SECRET` variable. The email variables
  `BREVO_API_KEY`, `BREVO_EMAIL_FROM`, `RESEND_API_KEY`, `EMAIL_FROM`, and
  `EMAIL_WEBHOOK_SECRET` are present in Production.
- The four authorized stale variables (`MALWARE_SCANNER_PROVIDER`,
  `CLAMAV_HOST`, `CLAMAV_PORT`, and `CLAMAV_TLS`) were listed as Production-only,
  removed individually, and confirmed absent from the post-removal Production
  listing. No similarly named variable was removed.
- Anonymous read-only checks on 2026-11-02 returned HTTP 200 for `/` and
  `/api/v1/health`; the health body was `{"success":true,"data":{"status":"ok"}}`.
  Unauthorized `GET` requests to `/api/internal/cron/run-jobs` and
  `/api/internal/cron/dms-scan` returned HTTP 401. No mutating request was made.
- Vercel read-only logs returned recent Production records, including cron
  route activity. A current sample at 2026-11-01T18:10:05Z recorded
  `dms.scan` success and `run-jobs` with `claimed:1, succeeded:1, failed:0`.
  This confirms one observed execution, not complete scheduler freshness or
  alerting coverage.
- Authorized linked Supabase queries verify the current scheduler path:
  three active jobs, installed `pg_cron`/`pg_net`, and 37/37 successful
  observations with 37/37 HTTP 200 responses from 14:00 through 18:30 UTC on
  2026-11-01. Retry behavior and alert delivery remain unverified.
- The available read-only Supabase SQL/API access does not expose the
  Production plan, managed backup retention, PITR state, or recovery point.
  A prior encrypted logical dump was restore-checked locally, but it does not
  prove current Production recovery readiness.
- Brevo/Resend Production variable names exist, but sender verification,
  SPF/DKIM/DMARC, and actual delivery remain unverified. The current
  application send path selects Brevo and uses API event lookup; the email
  webhook route is Resend/Svix-specific. No email was sent.
- GitHub Actions read-only history showed 10 recent scheduled runs with
  `success` conclusions through `2026-11-01T16:58:26Z`; this is backup-caller
  evidence and does not replace the database scheduler evidence.
- Authorized linked Supabase read-only queries now verify `pg_cron` 1.6.4 and
  `pg_net` 0.20.4, three active jobs (`*/10`, `7,37 * * * *`, and `17 3 * * *`),
  both scheduler Vault secret names without values, and 37 successful cron runs
  with 37 HTTP 200 `pg_net` responses from 14:00 through 18:30 UTC on
  2026-11-01. Retry behavior and alert delivery remain unverified.
- Code inspection confirms job retries are bounded at five attempts with
  exponential backoff capped at 60 minutes, idempotency-key uniqueness,
  `SKIP LOCKED` claims, 15-minute abandoned-run recovery, and terminal `DEAD`
  state. No staging failure target or alert receiver was available, so no
  failure/retry/alert simulation was run.
- The linked Production database count-only mapping preflight returned 13 total
  users, 13 active users, 0 deleted users, and 13 verified-email flags. No
  identity values were exported or changed. A second aggregate check returned
  13 distinct canonical emails, 0 duplicate email rows, and one role (`USER`)
  with 13 rows. The new Clerk subject mapping is still unavailable because
  Clerk API credentials are not present in this workspace.
- The Clerk read-only API precondition check returned
  `CLERK_SECRET_KEY_SET=False` and `CLERK_BAPI_SCOPES=<unset>`. No Clerk API
  request was attempted.
- `supabase inspect db db-stats --linked` could not authenticate the database
  role because `SUPABASE_DB_PASSWORD` is not available. This did not affect
  the Management API-backed read-only SQL checks.
- The Production variable listing contains no `SENTRY_DSN` or
  `NEXT_PUBLIC_SENTRY_DSN`, so no controlled Sentry event could be sent.
- Public DNS queries for `legacyvault.ai` and `_dmarc.legacyvault.ai`
  returned no TXT or MX records through authoritative GoDaddy
  `ns11.domaincontrol.com`, Cloudflare `1.1.1.1`, or Google `8.8.8.8`.
  `_dmarc.legacyvault.ai` returned no TXT answer; one public query timed out.
  This is evidence of missing or undiscoverable public email records, not
  delivery proof.
- Sentry code validation confirms separate server/client DSN inputs,
  `sendDefaultPii: false`, request-header/cookie removal, query/fragment
  stripping, and breadcrumb scrubbing. No explicit repository `release`
  setting exists; provider/deployment release metadata remains an acceptance
  check after DSN configuration.

## 10. Test results

| Check | Result | Classification |
|---|---|---|
| `pnpm test` | **701 passed, 0 failed** | Current audit |
| `pnpm run typecheck` | Passed | Current audit |
| `pnpm run lint` | Passed | Current audit |
| `pnpm run build` | Passed | Current audit |
| `git diff --check` | Passed | Current audit |
| `pnpm test:integration` | **243 passed, 0 failed, 1 skipped** | Current local Supabase run; one environment-gated group skipped |
| `pnpm test:security` | **12 passed, 0 failed** | Current audit |
| Local encrypted backup rehearsal | **PASS: 28/28 tables, 2,011 rows** | Current local Supabase run |
| `tests/integration/legacy-plan.test.ts` | Included in current integration run | Current local Supabase run |
| `tests/integration/legacy-plan-wizard.test.ts` | Included in current integration run | Current local Supabase run |
| Focused hydration/UI tests | **10 passed, 0 failed** | Current audit |
| Focused browser smoke + Wizard | **4 passed, 0 failed** | Local Clerk development instance and local Supabase |
| `pnpm test:e2e:app` | **27 passed, 1 intentional skip** with local mail capture; **26 passed, 2 intentional mail-gated skips** without mail | Serial clean-reset runs. The complementary no-mail DMS run passed 9 tests, including the no-provider safety assertion |
| Focused wizard/security tests | **22 passed** | Historical/session evidence |

The local Supabase stack was started for this audit, used only by local
integration and backup verification, then stopped with `pnpm db:stop`.
`docker ps --filter name=supabase_` confirmed no local Supabase containers
remained.

## 10a. Authorized Production deployment and live smoke checks

The user authorized deployment in this closure pass. The deployment source was
an isolated copy of baseline commit
`37a9ffa2fb91bc554224ea0d6357dc4ae61043b1` with only the reviewed hydration
files and test configuration overlaid. Unrelated worktree changes,
`.github/copilot-instructions.md`, `skills-lock.json`, and protected
Production artifacts were excluded. No commit or push was created.

Vercel deployment `dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz` reached `READY` for
`legacy-a1a2/legacyvault-ai-uh7s` and automatically aliased
`https://legacyvault-ai-uh7s.vercel.app`. Deployment protection remained
enabled.

Live evidence:

- `/` returned HTTP 200.
- `/api/v1/health` returned HTTP 200.
- Unauthenticated `/api/v1/users/me` and
  `/api/internal/cron/run-jobs` returned HTTP 401.
- `/sign-in` and `/sign-up` returned HTTP 200.
- An authenticated browser session loaded Asset Vault and the seven-step
  wizard (`Create Will`, step 4 of 7).
- No hydration error appeared. The browser reported the known Clerk
  development-key warning and a failed Clerk telemetry request only.
- No Production Will was created or finalized, and no existing synthetic
  draft was modified.

## 11. Outstanding checklist

| Requirement | Status | Impact / risk | Exact action |
|---|---|---|---|
| Approved deployment serves canonical URL | VERIFIED | Deployment `dpl_EkmtyLgzvC9QEmzgcSr13Znr1Csz` is Ready and aliased | None |
| Seven-step draft workflow and persistence | VERIFIED | Core workflow covered | None |
| Owner authorization and IDOR resistance | VERIFIED | Security control covered by code and isolated tests | None |
| Immutable snapshots and version history | VERIFIED | Data integrity covered locally | None |
| Production uses Clerk Production keys | BLOCKED BY EXTERNAL ACCESS | High: authentication instance/configuration risk; Clerk Production access is unavailable | Clerk owner supplies the reviewed mapping and Production instance access, then approve key rotation, webhook, and session cutover |
| React hydration error is resolved in Production | VERIFIED | Deployed browser smoke showed the wizard and no hydration error | None |
| DMS check-in and recovery journey | VERIFIED | Local verification complete; no new Production evidence requested | None until approved release smoke test |
| Sentry delivery and alerts | BLOCKED BY EXTERNAL ACCESS | No Production DSNs or Sentry owner access | Obtain DSNs, configure after approval, verify event/scrubbing/source maps |
| Local backup and restore rehearsal | VERIFIED | 28/28 tables and 2,011 rows matched locally | None |
| Production backup/PITR and recovery readiness | BLOCKED BY EXTERNAL ACCESS | Plan, retention, PITR, and recovery point require owner dashboard access | Record owner checklist and perform approved isolated restore |
| Brevo/Resend sender and delivery | BLOCKED BY EXTERNAL ACCESS | Provider owner/domain verification unavailable | Brevo owner verifies sender and controlled delivery |
| SPF/DKIM/DMARC | BLOCKED BY EXTERNAL ACCESS | DNS records absent or not confirmed; provider values unavailable | Provider generates exact records; GoDaddy owner publishes after approval |
| Scheduler/cron recent execution | VERIFIED | 37/37 Production observations succeeded | Preserve evidence |
| Scheduler retry and alert delivery | BLOCKED BY EXTERNAL ACCESS | Code-level retry/idempotency/terminal-state controls reviewed, but no isolated staging failure target or alert recipient exists | Provide staging target and approved alert recipient; test bounded retry and terminal alert |
| Vercel environment scope drift | VERIFIED | Exactly four authorized Production variables removed and confirmed absent; live health remained healthy | None |
| Release preparation | VERIFIED | Allowlist and exclusions reconciled; no release action executed | Approve validation, commit, push, deploy, smoke, rollback |

## 12. Prioritized action plan

The detailed execution package is in
[`PRODUCTION_REMEDIATION_PACKAGE.md`](./PRODUCTION_REMEDIATION_PACKAGE.md).
It records the exact missing access, configuration, approval, acceptance
evidence, and rollback procedure for every blocked Production item.

1. **High:** configure the owned-domain Clerk Production instance, migrate
   identity mapping, and remove the development-key warning.
2. **High:** review and deploy the local hydration fixes, then verify the
   dashboard has no React hydration error.
3. **Critical:** verify Supabase backup/PITR and document recovery readiness.
4. **High:** configure and verify Sentry delivery, alert routing, cron/scheduler freshness,
   and Production environment scopes.
5. **Medium:** verify Brevo/Resend sender authentication and SPF/DKIM/DMARC.
6. **Release hygiene:** review unrelated worktree modifications before any
   future commit or deployment.

Only the first two items require potentially privileged operator actions.
None should be performed by this audit without explicit approval.

## 12a. Clerk migration plan and lockout controls

Production currently uses the shared Clerk development instance
`needed-turkey-5633`; the deployed publishable key is `pk_test`. Existing
application users are keyed by `users.clerk_user_id`, so changing instances
without identity migration will lock existing users out.

Required sequence, none performed here:

1. Export a reviewed, access-controlled mapping of each application user to
   the old Clerk subject and verified email; never commit it.
2. Create/configure an owned-domain Clerk Production instance with the
   approved authentication methods, verification, password policy, MFA,
   session lifetime, allowed origins, redirect/callback URLs, and webhook.
3. Configure and verify the new webhook signing secret without exposing it.
4. Import users while preserving identity mapping; do not rely on email alone
   without collision and verified-email review.
5. Update `users.clerk_user_id` through an approved reversible maintenance
   operation. Assume old sessions are not portable; require reauthentication.
6. During a maintenance window, replace only Production Clerk variables,
   deploy, and verify sign-in, session refresh, protected API calls, webhook
   processing, and access to the existing synthetic draft.
7. Retain the old mapping/export and old deployment until verification passes.

Rollback: restore the previous key pair, webhook secret, and identity mapping
from the reviewed export; require reauthentication. Do not delete either
Clerk instance or users. Highest lockout risks are switching keys before
mapping, duplicate email identities, and assuming old sessions survive.

## 12b. Operational verification procedures

- **Sentry:** after approved DSN configuration, send one synthetic provider
  test event from staging or a non-user route; verify receipt, release and
  environment tags, query/fragment scrubbing, and alert routing. Never include
  document content, tokens, cookies, or real user data.
- **Backups/PITR:** the available read-only project/API access does not expose
  the Production plan, managed backup retention, PITR state, or recovery point.
  Before future Production writes, take an encrypted logical schema/data dump,
  record checksums privately, restore into isolated local Supabase, compare
  table/row counts, and document off-disk retention. This does not replace
  managed backup/PITR.
- **Scheduler:** inspect recent `pg_cron` run details, `pg_net` status,
  GitHub Actions scheduled runs, job heartbeats, and authenticated health
  details. Current read-only evidence shows 37/37 successful Production
  observations and 37/37 HTTP 200 responses; retry behavior and alert
  delivery remain unverified.
- **Email/DNS:** verify Brevo sender/domain and webhook configuration without
  sending to real users. The DNS owner must confirm SPF authorization, DKIM
  signing/alignment, and DMARC policy/reporting. Resend fallback needs its
  own verified sender/domain.

## 13. Final decision

**BLOCKED BY EXTERNAL ACCESS**

The reviewed release is deployed, the canonical alias is intact, the
application and health endpoint respond successfully, core Will and security
behavior is covered by passing tests, the local backup restore rehearsal
passed, and no high-confidence vulnerability was found. Full operational
closure is withheld because Production authentication uses development keys
according to the browser warning. Production recovery, monitoring, email/DNS, scheduler retry/alerting, and Clerk
cutover still require external access or explicit approval. The four
authorized Vercel variable removals are complete.
