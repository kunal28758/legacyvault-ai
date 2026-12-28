# System Architecture — LegacyVault AI

**Purpose**: Explain how the baseline system is put together so that
contributors and agents share one mental model. It organizes decisions that
are made elsewhere; it does not make new ones.

**Canonical sources**: [`ARCHITECTURE_DECISIONS.md`](../ARCHITECTURE_DECISIONS.md)
(ADR-001 … ADR-016), `specs/001-baseline-product-spec/plan.md` (§ Technical
Context, § Project Structure, § Request pipeline, § Background processing),
`data-model.md`, `contracts/api-contracts.md`, constitution v2.0.1
(Principle VIII, Technology Stack).

**Status**: ✅ **Implemented & deployed on `master`** (Next.js 16.5.1 + React 19.2.8, Clerk auth, Supabase migrations `0001`–`0021`, GitHub Actions CI + Vercel). The pre-implementation placeholder note from 2026-09-18 is retained below in historical context.

---

## 1. Shape of the system

One **Next.js 16 (App Router) + React 19 + TypeScript** application at the
repository root (ADR-001). There is no separate backend service, no
`frontend/`/`backend/` split, and no monorepo tooling. Presentation and
server-side business logic are separated by **module boundary**:

```
app/            React Server/Client Components, layouts, Route Handlers
components/     UI (shadcn/ui primitives, layout, forms, wizard, shared)
lib/api/        withApi() request pipeline, errors, validation, clients
lib/auth/       Clerk helpers: requireUser, requireRole, reverification, ensureAppUser
lib/services/   business logic (the only place business rules live)
lib/repositories/ data access (typed supabase-js, rpc() to guarded functions)
lib/{ai,email,storage,jobs,security,audit,observability,config,validators,types}
supabase/       SQL migrations (schema, privileges/RLS, functions), seed
```

The full target tree is in `plan.md` § Project Structure. Managed platform
services are reached only through server-side adapter modules (constitution
VIII).

## 2. Platform boundaries

| Concern | Platform / component | ADR |
|---|---|---|
| Hosting, serverless functions, cron, edge WAF | Vercel | 011, 006, 007 |
| Identity, sessions, MFA, reverification, webhooks | Clerk (sole authentication system) | 003 |
| Relational data, RLS, transactional functions | Supabase-managed PostgreSQL (SQL migrations, no ORM) | 002, 004 |
| Private object storage, signed URLs | Supabase Storage (`documents`, `videos`) | 005 |
| Background work | PostgreSQL `jobs` table drained by Vercel Cron (+ `pg_cron` redundancy in production); no Redis/BullMQ | 006 |
| AI | OpenAI and Google Gemini behind the in-house `AIProvider` interface | 008, 016 |
| Email | `EmailProvider` abstraction; Brevo sends all mail, Resend fallback (ADR-009 r2) | 009 |
| Monitoring | Sentry, structured JSON logs (pino), health endpoint | 010 |
| Malware scanning | None — removed; uploads are checked for size and type only | 017 (supersedes 015) |

Superseded and **not** part of the baseline (historical only — see
`research.md` "Superseded (history)"): Express.js, Prisma, AWS S3/MinIO,
Redis/BullMQ, Supabase Auth, MongoDB, Multer, Nodemailer, Winston, Puppeteer.

## 3. Request path (`/api/v1`)

Every public API is a Route Handler under `app/api/v1/**` wrapped by
`withApi()` (`plan.md` § Request pipeline; contract header in
`api-contracts.md`):

```
correlation id → Cache-Control: private, no-store → authentication
  (Clerk session | access cookie | cron secret | webhook signature | public)
→ role check (users.role in PostgreSQL) → optional reverification
→ CSRF origin check (mutations) → rate limit (Postgres counters)
→ Zod validation → handler → service → repository → PostgreSQL / Storage / Clerk API
→ { success, data, meta } | safe error envelope (+ Sentry, DENIED/FAILURE audit)
```

Authentication modes: Clerk session (users/admins), **access cookie**
(external recipients after a one-time token exchange — ADR-014), `CRON_SECRET`
bearer (internal cron), webhook signature verified over the raw body (Clerk /
Svix and email-provider webhooks), public (health, emergency-access
request/verify, access exchange). Server Components read through the same services (never via
HTTP to the app's own handlers).

## 4. Data path and write protection

- Reads use the **user-scoped** Supabase client (publishable key + Clerk
  session token) so RLS applies; system paths use the **service** client
  (server-only secret key).
- Writes follow the three-class model in `data-model.md` § Write-Protection
  Model (ADR-004 r2/r4): Class A plain user data via column allow-lists
  (never encrypted columns; every direct change trigger-audited); Class B
  invariant-bearing data — including asset creation, sensitive fields and
  deletion — only through guarded `SECURITY DEFINER` functions; Class C
  system tables via the service role only.
- Multi-step, all-or-nothing workflows (plan finalization, assignments, DMS
  and emergency-access transitions, AI draft confirmation, job claiming) are
  PostgreSQL functions invoked with `rpc()` so they run in one transaction.
- **Security boundary (`0020_security_hardening.sql` + `0021_revoke_direct_authenticated_rpcs.sql`)**: sensitive
  state-changing RPCs (`dms_*`, `ea_*`, `confirm_ai_draft`,
  `issue_access_token`, `issue_document_share_token`, `resend_access_token`,
  `set_encrypted_fields`) are revoked from `authenticated` and invoked solely
  via `service_role`-only `*_as_user(p_user_id, ...)` wrappers after `withApi()`
  verifies session, MFA enrollment, step-up reverification, grace-period status,
  and rate limits. Copilot single-use confirmations are stored atomically in
  `copilot_consumed_confirmations`.

See [`../database/DATABASE_ARCHITECTURE.md`](../database/DATABASE_ARCHITECTURE.md).

## 5. Files

Uploads never pass through the application server (Vercel request-body
limits): the server issues a **signed upload URL** (documents, ≤ 50 MB) or a
**resumable TUS target** (videos, ≤ 500 MB) straight into the private
`documents` or `videos` bucket; the browser uploads directly; a `complete`
step verifies actual size and magic bytes, and `promote_upload()` creates the
metadata rows (the object stays at its key). No malware scan runs (ADR-017). Downloads and
previews use server-minted **signed URLs (15 minutes)** after authorization
(ADR-005). Files are encrypted at rest by the storage provider (ADR-005 §4);
in addition, **opt-in client-side zero-knowledge encryption** (PBKDF2-SHA256 +
AES-256-GCM in Web Crypto, `legacyvault-zk-v2` `.zk.txt` UTF-8 JSON envelope
with AAD-authenticated metadata and `v1` read compatibility, ADR-013) can be
enabled per document upload in `UploadDialog` so plaintext and passphrase never
leave the browser (`lib/client/zk-crypto.ts`).
Browser **Video Legacy capture** (`MediaRecorder` preview/retake/upload in
`RecordVideoDialog`) is enabled under `Permissions-Policy: camera=(self), microphone=(self)`.

## 6. Background processing

```
Service ──enqueue──▶ jobs (PostgreSQL, same transaction where atomic)
Vercel Cron ─▶ /api/internal/cron/run-jobs    every 5 min  (claim_jobs FOR UPDATE SKIP LOCKED)
Vercel Cron ─▶ /api/internal/cron/dms-scan    hourly       (enqueue one dms.scan job → handler enqueues DMS transition jobs)
Vercel Cron ─▶ /api/internal/cron/housekeeping daily       (expiry sweeps, purges, retention)
pg_cron + pg_net (production) ─▶ same endpoints (redundant trigger)
health check ─▶ last successful dms.scan ≤ 2× interval, else CRITICAL audit + alert
```

Handlers are idempotent; unknown job types stay QUEUED (never DEAD) so later
phases can register handlers (ADR-006, `data-model.md` §22).

## 7. External recipients (beneficiaries, trusted contacts, emergency contacts)

All external recipients are `Beneficiary` records. Access of any kind
(direct share, Dead Man Switch release, emergency grant) is an `access_tokens`
row. The recipient's emailed link carries the token once; the public
`/access` page exchanges it (`POST /api/v1/access/exchange`) for an encrypted,
httpOnly, path-scoped cookie, supports client-side **English / हिन्दी / Hinglish**
localization (`lib/client/portal-i18n.ts`), and every `/api/v1/access/*` request
re-checks revocation, expiry and beneficiary status (ADR-014). Owners can dry-run
what a recipient sees via `GET /api/v1/beneficiaries/[id]/preview`. Emergency-access
requesters verify by email OTP before the owner (or the configured timeout
rule) decides.

In addition, **Advisor & Executor Review** (`advisor_reviews` + `advisor_comments`,
migration `0016`) lets owners mint a revocable read-only `/advisor#t=…` link
exchanged for a path-scoped cookie (`lv_advisor` on `/api/v1/advisor/portal`,
`Referrer-Policy: no-referrer`) so invited lawyers/executors can inspect plan
sections, beneficiary names, and vault document titles (never encrypted values
or files) and leave section-scoped feedback comments. Legal-style PDF exports
are rendered server-side via `@react-pdf/renderer` (`/api/v1/legacy-plans/[id]/pdf`),
and **AI Will Studio** (`/ai/will-generator`) generates versioned `WILL_DRAFT`
records in `ai_drafts` with confirmation gating (`AI_PROVIDER_ORDER`). Backup DMS
and Emergency reminder channels support `.ics` calendar sync, HTTPS webhooks,
and Twilio-ready SMS/WhatsApp adapters (`lib/notifications/channels.ts`).

## 8. Cross-cutting rules

- Business logic lives in `lib/services` — never in handlers, Server
  Components, Server Actions or UI (constitution VIII).
- Server-only modules import `server-only`; only `NEXT_PUBLIC_*` variables
  reach the browser (constitution I).
- Every response is `Cache-Control: private, no-store`; user-data route groups
  are never statically prerendered or `use cache`d (ADR-001, constitution XV).
- Every security-relevant operation is audited with actor, action, resource,
  outcome and correlation id (constitution XII).
- Next.js 16 conventions apply (`proxy.ts` replaces `middleware.ts`); read
  `node_modules/next/dist/docs/` before framework code (`AGENTS.md`).

## 9. Environments and deployment

Vercel previews per pull request, staging on the main branch, production
behind manual approval; Supabase projects and Clerk instances per environment;
gated `supabase db push` for migrations; GitHub Actions CI with blocking test
gate (ADR-011, T016/T238/T246). Details and prerequisites:
[`../development/ENVIRONMENT_MATRIX.md`](../development/ENVIRONMENT_MATRIX.md).

## 10. Open items affecting architecture

Tracked in [`../PROJECT_STATUS.md`](../PROJECT_STATUS.md) § 5: platform tiers (Vercel cron/`maxDuration`, Supabase file
limit/PITR, Clerk session features), Clerk failed-sign-in event coverage
(T203), audit-log retention schedule.
