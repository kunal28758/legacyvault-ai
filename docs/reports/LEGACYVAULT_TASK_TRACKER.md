# LegacyVault AI — Verified QA Task Tracker

Persistent tracker produced by the **Final Master Completion & Verified QA** assignment.
Updated 2026-11-03 · HEAD/verification synced 2026-12-14. Progress survives session
interruption; statuses use the assigned vocabulary: `NOT STARTED` / `IN PROGRESS` /
`BLOCKED` / `FIXED — PENDING VERIFICATION` / `VERIFIED COMPLETE`.

- Branch: `master` (production) · synced with `fix/ai-stream-timeout-preview` (migrations `0001`–`0016` applied locally & pushed to linked remote Supabase `zlgmthrdoxyfkldeaxyl`)
- Synthetic draft ID preserved (unchanged): `00d27f19-5a23-4ee7-ad27-eca5f13e655d`
- Deployment `dpl_GWUCEz9csffSxszv4kg426YSCcrL` superseded: `4aaf6d6` fast-forwarded
  onto `master` and deployed (Vercel *Production / Current*) 2026-12-13
- Pre-existing user modifications (23 files) preserved; this pass touched only
  `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `components/layout/auth-layout.tsx`,
  `app/globals.css`.

## Environment established for real testing

Authenticated E2E was **not** blocked: the local Supabase stack (`127.0.0.1:54321`)
was started (`supabase start`), the domain schema (migrations 0001–0015) confirmed
present, `.env.local` verified to point at that local stack, and Clerk **development**
keys present (`sk_test`/`pk_test`, instance `needed-turkey-5633`). Real browser E2E
was executed against `next dev` on `localhost:3000`.

## Task inventory

| ID | Task | Pri | Status | Verification evidence |
|---|---|---|---|---|
| T-001 | Baseline health (typecheck, lint, unit+security) | P0 | VERIFIED COMPLETE | `tsc --noEmit` exit 0; `eslint --max-warnings=0` exit 0; `vitest` 701 passed / 70 files |
| T-002 | Production build | P0 | VERIFIED COMPLETE | `next build` "Compiled successfully" exit 0 (re-run after Next 16.4.4 upgrade) |
| T-003 | TODO / FIXME / stub / unimplemented scan | P2 | VERIFIED COMPLETE | All matches benign (UI placeholder props, test fixtures, `.env.example`); no dead code |
| T-004 | Dead-UI scan (`href="#"`, empty onClick, disabled, "coming soon") | P2 | VERIFIED COMPLETE | No dead interactive elements found |
| T-005 | Authenticated E2E: login, dashboard, session, logout, protected routes, CRUD, uploads | P0 | VERIFIED COMPLETE | Playwright non-AI suite: **26 passed / 2 skipped / 0 failed** (workers=2). Session persists across reload + ends on sign-out; anon `/dashboard`→`/sign-in`; beneficiary CRUD; dashboard+mobile nav |
| T-006 | `create-will-journey` single failure under 3 parallel workers | P1 | VERIFIED COMPLETE | Root cause = local-stack contention (loading skeleton exceeded 60s budget). Passes **in isolation** (1 passed) and in the workers=2 full re-run (0 failed). Not a product defect |
| T-007 | Dependency vulnerabilities (Next RCE + all transitive) | P0 | VERIFIED COMPLETE | `next`/`eslint-config-next`/`@next/env` 16.3.8→16.5.1; `zod`→4.6.7; overrides for `undici`/`body-parser` and (2026-12-14) `cross-spawn`, `ws`, `hono`, `@hono/node-server`, `fast-uri`, `ip-address`, `terser`, parent-scoped `glob`/`minimatch`. `pnpm audit --prod`: **0 critical / 0 high / 0 moderate / 0 low**. Full gate re-passed (701/701) |
| T-008 | Secrets exposure review (source, git, client bundle) | P0 | VERIFIED COMPLETE | No real secrets in git-tracked source (only test placeholders). Only public values are `NEXT_PUBLIC_*` (Clerk pk, Supabase URL/anon under RLS, Sentry DSN); no client component reads a server secret |
| T-009 | Security headers / CSP | P1 | VERIFIED COMPLETE | E2E asserts CSP `nonce-` on landing; `X-Frame-Options: DENY` + `frame-ancestors 'none'` observed; `Cache-Control: private, no-store` via `with-api` |
| T-010 | Prior issue #1 — mobile homepage header cramped | P1 | VERIFIED COMPLETE | Real browser @390/360: no overlap/clip/edge-touch; hamburger sheet works; status pill collapses to dot below 640px |
| T-011 | Prior issue #2 — duplicate home links on auth pages | P1 | VERIFIED COMPLETE | Removed redundant mobile-only "Home" link (`auth-layout.tsx`); headless @390/360/414/729 now shows a single visible home link (`LegacyVault AI home`) |
| T-012 | Prior issue #3 — Clerk widget fit at 390px (previously inferred) | P1 | VERIFIED COMPLETE | Added scoped fluid card rule (`globals.css`). Headless device widths: card 358/328/382px at 390/360/414 with **overflow 0**; 400px preserved at 729 |
| T-013 | Accessibility (WCAG 2.0 A/AA) | P1 | VERIFIED COMPLETE | axe-core scans in `legacy-execution.spec.ts` assert zero violations on recipient/release views; passed in full suite |
| T-014 | AI integration config & provider error handling | P1 | VERIFIED COMPLETE (code+unit) | Server-only key handling confirmed; unit tests cover timeout / rate-limit failover / malformed responses. **Live provider calls intentionally not exercised** to avoid spending API credits (see T-019) |
| T-015 | Deployment readiness inspection (no deploy) | P1 | VERIFIED COMPLETE | Build config, env separation, middleware (`proxy.ts` fail-closed), Vercel config inspected; Clerk Development instance is intentional for current deployment |
| T-016 | Real-world signup email verification / OTP on production | P0 | BLOCKED (owner-side) | Requires an external inbox / OTP the agent cannot access. **Confirmed 2026-12-14** against production `https://legacyvault-ai-uh7s.vercel.app`: serves a Clerk **development** instance (public key prefix `pk_test_`); its public config = `email_address.used_for_first_factor=true`, `verifications=email_code` (i.e. **OTP** is the sign-in method), `password.used_for_first_factor=false`, `phone_number.enabled=false`. Sign-in is **email-first** — no upfront password/OTP field; an existing account then gets an emailed 6-digit code. Real-inbox delivery needs a Clerk production instance + verified sending domain (dev-mode alternative: `+clerk_test` email → code `424242`). **Owner decision (2026-12-14):** no custom domain available, so the Clerk production instance is deferred; the existing email+password / Google flow on the development instance is used as-is. Google OAuth and `+clerk_test` email code are the working paths. |
| T-017 | Screenshot evidence capture | P3 | VERIFIED COMPLETE | Captured via headless Playwright against a production build (`next start`): `desktop-1440` + `mobile-390` shots of `/`, `/sign-in`, `/sign-up` in `docs/reports/evidence/2026-12-14/` (6 PNGs). Supersedes the earlier hidden-IDE-browser-panel limitation |
| T-018 | Live production re-verification reflecting current tree | P2 | VERIFIED COMPLETE | Deployed `6cb753b` (2026-12-14). Production routes green: `/`, `/sign-in`, `/sign-up` 200 with CSP `nonce-` + `X-Frame-Options: DENY`; `/api/v1/health` 200 `{"status":"ok"}`; `/api/v1/users/me` and `/api/internal/cron/run-jobs` → 401 signed out |
| T-019 | Live AI generation end-to-end (paid/quota provider) | P2 | PARTIAL — STUDIO VERIFIED | New AI Will Studio (`tests/e2e/new-features.spec.ts` `@ai-provider`) passed live end-to-end (draft generation + Will PDF download). In `tests/e2e/ai-assistant.spec.ts`, text answer (Groq failover) and first PDF summary succeeded cleanly; the follow-up attachment prompt hit Gemini's free-tier quota (`AI_DOCUMENT_PROVIDERS` restricts vault attachments to Gemini). Production billing key recommended for sustained multi-turn document analysis |
| T-020 | Nine post-launch features + migration `0016` | P0 | VERIFIED COMPLETE | Implemented Will PDF export, AI Will Studio, browser video recording, Web Speech voice input, Beneficiary Preview simulator, `.ics` + webhook/Twilio reminder channels, Advisor Review portal (`0016_advisor_review.sql`), `/access` `en`/`hi`/`hinglish` localization, and client-side Zero-Knowledge AES-256-GCM `.zk.txt` encryption. Covered by unit (`new-features.test.ts`), integration (`advisor-review.test.ts`), and authenticated E2E (`new-features.spec.ts`, 4/4 non-AI + AI Will Studio live) |
| T-021 | Formatting & CI alignment | P1 | VERIFIED COMPLETE | Fixed Prettier formatting across all tracked source/test files (`pnpm format:check` exit 0); GitHub Actions `master` CI jobs green |

## Remaining accepted risk (documented, not fixed)

- **None outstanding (2026-12-14).** The 2026-12-14 override pass cleared every
  previously-accepted advisory (hono, ip-address, fast-uri, minimatch, glob,
  @hono/node-server, terser, cross-spawn, ws): `pnpm audit --prod` = 0/0/0/0.

## Full-gate verification (2026-12-14 — latest post-feature pass)

Locally runnable gates verified on the post-feature codebase (migrations `0001`–`0016` active):

| Gate | Result |
|---|---|
| `pnpm typecheck` | clean (exit 0) |
| `pnpm lint` | clean (exit 0) |
| `pnpm format:check` | clean (`All matched files use Prettier code style!`) |
| `pnpm build` | green — Next.js 16.5.1 |
| `pnpm test` (unit + security) | 71 files / 707 tests passed |
| `pnpm test:integration` | 23 files / 244 passed, 1 skipped |
| `pnpm test:e2e:app` | `smoke`–`upload-progress` 31-test baseline: 29 passed, 2 skipped (`mail-capture`), 0 failed; `new-features.spec.ts`: 4/4 non-AI passed + AI Will Studio `@ai-provider` live passed |
| `pnpm audit --prod` | 0 vulnerabilities |

Production deployed on `master` and verified live (`https://legacyvault-ai-uh7s.vercel.app`: `/`, `/advisor`, `/access`, `/api/v1/health` → 200; `/api/v1/advisor/portal` → 401; protected dashboard/API routes → 307 auth redirect).

## Verdict

Core product, authentication, security, responsive and accessibility work is
**VERIFIED COMPLETE**, and the production deploy has been performed and
route-verified. Remaining items are **BLOCKED** strictly by external access
(real inbox/OTP), screenshot tooling limits, and intentional credit preservation —
none are unresolved critical/high defects.
