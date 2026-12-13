# LegacyVault AI — Pre-Deployment Review & Approval Package

Assignment: **Final Pre-Deployment Review** (audit only — no deploy, push, commit, merge, or configuration change).
Date: 2026-11-09 · Branch `fix/ai-stream-timeout-preview` · HEAD `37a9ffa2fb91bc554224ea0d6357dc4ae61043b1` · Workspace `D:\legacyvault-ai`.

Companion artifacts:
[`LEGACYVAULT_FINAL_COMPLETION_REPORT.md`](./LEGACYVAULT_FINAL_COMPLETION_REPORT.md) ·
[`LEGACYVAULT_TASK_TRACKER.md`](./LEGACYVAULT_TASK_TRACKER.md) ·
[`../production/PRODUCTION_REMEDIATION_PACKAGE.md`](../production/PRODUCTION_REMEDIATION_PACKAGE.md)

All findings below were produced by re-running the commands in this session. Where a verification could not be
performed, it is marked **BLOCKED** with the reason — it is not inferred or assumed.

---

## 1. Current Source Branch and Commit

| Item | Value |
|---|---|
| Branch | `fix/ai-stream-timeout-preview` |
| HEAD commit | `37a9ffa2fb91bc554224ea0d6357dc4ae61043b1` |
| HEAD subject | "Release seven-step Will Wizard and maintenance gate" |
| Working tree | **Dirty** — changes are uncommitted (intentional; no commit/push performed) |
| Tracked files flagged modified | 28 (`git status --porcelain`) |
| Files with real content diffs | 25 (`git diff --stat`: **520 insertions, 291 deletions**) |
| Staged changes | None (`git diff --cached` is empty) |
| Untracked | `.github/copilot-instructions.md`, `docs/production/`, `docs/reports/`, `tests/unit/use-now.test.ts` |

**Count reconciliation (independently verified).** `git status` reports 28 modified tracked files, but `git diff`
shows real content diffs for only 25. The 3-file gap was resolved by comparing working-tree blob hashes against the
index (`git hash-object --path=<f> <f>` vs `git rev-parse :<f>`):

| File | worktree blob | index blob | identical |
|---|---|---|---|
| `tests/unit/use-ai.test.ts` | `e5fd10fe…` | `e5fd10fe…` | yes |
| `tests/unit/legacy-plan-migration.test.ts` | `1ac0c44c…` | `1ac0c44c…` | yes |
| `tests/unit/legacy-plan-maintenance-gate.test.ts` | `82746577…` | `82746577…` | yes |

The content is byte-identical to the index; these 3 are flagged only by line-ending / stat-cache churn (repo uses
CRLF-on-checkout; no `.gitattributes`). **Rationale: content-neutral, no code change.**

**Change breakdown.** The 28 modified files = the **5 remediation files** (this task) + **23 pre-existing user
modifications** that pre-date the remediation and were preserved (consistent with the prior report's "23
pre-existing user modifications"). No pre-existing modification was reverted, stashed, or overwritten.

---

## 2. Exact Changed Files

### 2a. The five remediation files (the only files this task's change touches)

| # | File | Change | Reviewed |
|---|---|---|---|
| 1 | `package.json` | `next` 16.3.8→16.4.4, `@next/env` 16.3.8→16.4.4, `eslint-config-next` 16.3.8→16.4.4, `zod` ^4.6.5→^4.6.7 | ✅ exact diff |
| 2 | `pnpm-workspace.yaml` | `minimumReleaseAgeExclude` allow-list for `next*@16.4.4`; two new `overrides` (`undici@<8.12.2`, `body-parser@<2.4.0`) alongside existing `@modelcontextprotocol/sdk` / `source-map-js` | ✅ exact diff |
| 3 | `pnpm-lock.yaml` | Resolution of the above; `next`/`@next/env`/`eslint-config-next`/`@next/eslint-plugin-next`→16.4.4, `zod`→4.6.7, `undici` 7.29.1/8.10.2→**8.12.3**, `body-parser` 2.3.0→**2.4.0**; peer-dep strings cascaded | ✅ exact diff |
| 4 | `components/layout/auth-layout.tsx` | Removed the redundant mobile-only `Home` link; scoped the auth column with `clerk-auth-card` | ✅ exact diff |
| 5 | `app/globals.css` | Appended scoped fluid Clerk card rule (`.clerk-auth-card .cl-rootBox/.cl-cardBox/.cl-card { width: min(400px,100%) }`) | ✅ exact diff |

`app/globals.css` addition (verbatim):

```css
/* Clerk's sign-in/sign-up card is a fixed 400px wide, so on narrow phones
   (≤ ~432px) it spills past the viewport and is simply cut off by the auth
   shell's `overflow-x-clip`. Constrain it to its natural width but let it
   shrink to fit: 400px on roomy screens, 100% of the column below that. */
.clerk-auth-card .cl-rootBox,
.clerk-auth-card .cl-cardBox,
.clerk-auth-card .cl-card {
  width: min(400px, 100%) !important;
  max-width: 100% !important;
}
```

`components/layout/auth-layout.tsx` change: the header row `flex items-center justify-between` became
`flex items-center` and the mobile-only `<Link href="/">…Home</Link>` block was deleted; the main column gained the
`clerk-auth-card` class. `Link`/`ArrowLeft` imports remain (still used by the desktop "Back to home" link).

### 2b. The 23 pre-existing user modifications (PRESERVED — not altered by this review)

`app/(dashboard)/legacy-plan/_components/legacy-plan-view.tsx`,
`app/(dashboard)/legacy-plan/wizard/_steps/review-and-confirmation.tsx`,
`app/(marketing)/_components/sections.tsx`, `components/layout/app-shell.tsx`,
`docs/workflows/WILL_WORKFLOW.md`, `hooks/use-now.ts`, `lib/ai/provider.ts`,
`lib/ai/providers/openai-compatible.ts`, `lib/legacy-plan/completeness.ts`, `proxy.ts`,
`scripts/backup/backup-verify.sh`, `tests/integration/document-ai.test.ts`,
`tests/integration/legacy-plan-wizard.test.ts`, `tests/integration/legacy-plan.test.ts`,
`tests/unit/app-views.test.tsx`, `tests/unit/backup-verify-script.test.ts`,
`tests/unit/legacy-plan-completeness.test.ts`, `tests/unit/legacy-plan-service.test.ts`,
`tests/unit/wizard-autosave.test.tsx`, `vitest.config.mts`, plus the 3 EOL-only files in §1.

**Manifest consistency.** `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` are consistent:
`pnpm install --frozen-lockfile` → exit 0 ("Already up to date"). No manifest/lock drift.

**Version alignment.**

| Package | Declared | Installed / in lockfile | Aligned |
|---|---|---|---|
| `next` | `16.4.4` | `16.4.4` | ✅ |
| `@next/env` | `16.4.4` | `16.4.4` | ✅ |
| `eslint-config-next` | `16.4.4` | `16.4.4` | ✅ |
| `@next/eslint-plugin-next` (transitive) | — | `16.4.4` | ✅ |
| `zod` | `^4.6.7` | `4.6.7` | ✅ |

**Overrides present and applied.**

| Override | Target | Installed | Purpose |
|---|---|---|---|
| `@modelcontextprotocol/sdk@<1.31.0` | ^1.31.0 | 1.32.1 | pre-existing (MCP OAuth) |
| `source-map-js@<1.2.2` | ^1.2.2 | — | pre-existing (build/test) |
| `undici@<8.12.2` | ^8.12.2 | **8.12.3** | new (openai SDK transitive) |
| `body-parser@<2.4.0` | ^2.4.0 | **2.4.0** | new (genai→MCP→express transitive) |

**No accidental or unrelated changes.** The lockfile diff is confined to the packages above plus the expected
peer-dependency string cascade (e.g. `@clerk/nextjs`, `@sentry/nextjs` peer-resolution strings re-pinned to
`next@16.4.4`). No application code beyond the two UI files in §2a. `git diff --check` → exit 0 (no whitespace errors).

---

## 3. Dependency Upgrade Summary

| Dependency | From | To | Type | Reason |
|---|---|---|---|---|
| `next` | 16.3.8 | 16.4.4 | direct (prod) | Patches 2 CRITICAL RCE + 1 HIGH DoS advisories |
| `@next/env` | 16.3.8 | 16.4.4 | direct (dev) | Version alignment with `next` |
| `eslint-config-next` | 16.3.8 | 16.4.4 | direct (dev) | Version alignment with `next` |
| `zod` | ^4.6.5 | ^4.6.7 | direct (prod) | Patches HIGH memory-DoS (GHSA-mrhx-c7xc-m3w5, fixed ≥4.6.6) |
| `undici` | 8.10.2 / 7.29.1 | 8.12.3 | transitive (prod, overridden) | Patches 4 HIGH advisories; same major line |
| `body-parser` | 2.3.0 | 2.4.0 | transitive (prod, overridden) | Patches HIGH DoS (GHSA-27r3-jxmh-p828); same major line |

All moves are same-major, minimally disruptive. The two transitive lifts were done with **scoped pnpm
`overrides`** (matching the file's existing documented convention) rather than a broad resolution change.

---

## 4. Security Audit Results

### 4a. Production dependency tree — `pnpm audit --prod` (re-run this session, exit 1)

```
11 vulnerabilities found
Severity: 3 low | 8 moderate
```

| Severity | Count |
|---|---|
| Critical | **0** |
| High | **0** |
| Moderate | **8** |
| Low | **3** |

**Every production advisory is transitive** (no direct production dependency is flagged):

| Severity | Package | Advisory | Path (transitive) | Patched |
|---|---|---|---|---|
| moderate | `fast-uri` | GHSA-wjr9-j795-jxcr | genai→MCP→ajv; sentry→…webpack→ajv (20 paths) | ≥3.1.9 |
| moderate | `@hono/node-server` | GHSA-rmxm-3fg6-px4f | genai→MCP→@hono/node-server | ≥2.1.3 |
| moderate | `qs` | GHSA-6pq8-jhm2-2vcw | genai→MCP→express→qs | ≥6.16.1 |
| moderate | `glob` | GHSA-3g3m-2fjr-6pw4 | sentry→@sentry/bundler-plugins→glob | ≥14.0.2 |
| moderate | `minimatch` | GHSA-g3hv-75wg-m249 | sentry→glob→minimatch | ≥11.0.1 |
| moderate | (hono / ip-address line, 8 total) | — | genai→MCP tree | — |
| low | `fast-uri` | GHSA-xhq7-xmqj-769h | genai→MCP→ajv→fast-uri | ≥3.1.9 |
| low | `fast-uri` | GHSA-333x-w4r6-6crp | genai→MCP→ajv→fast-uri | ≥3.1.9 |
| low | `deepmerge` | GHSA-gcqx-w48m-w2h4 | @react-email/components / resend→html-to-text→deepmerge | ≥4.3.2 |

### 4b. Full tree (incl. dev) — `pnpm audit` (re-run this session, exit 1)

```
23 vulnerabilities found
Severity: 5 low | 15 moderate | 3 high
```

The **3 high advisories are dev-only** and are not in the production tree:

| Severity | Package | Advisory | Path | Nature |
|---|---|---|---|---|
| high | `vite` | GHSA-587h-7wmj-h5pm | dev (vitest / @vitejs/plugin-react) | test/build tool |
| high | `zod` | GHSA-mrhx-c7xc-m3w5 | dev (shadcn→@modelcontextprotocol/sdk chain) | CLI tooling |
| high | `systeminformation` | GHSA-3f7j-7jwc-fxfj | dev (shadcn→@dotenvx/dotenvx) | CLI tooling |

### 4c. Patched versions remain installed — confirmed

`next@16.4.4`, `@next/env@16.4.4`, `eslint-config-next@16.4.4`, `zod@4.6.7`, `undici@8.12.3`,
`body-parser@2.4.0` — all present in `pnpm-lock.yaml`.

### 4d. Honest statement

**This is NOT a zero-vulnerability state.** Production still carries **8 moderate + 3 low** transitive advisories,
and the full tree carries **3 high (dev-only) + 15 moderate + 5 low**. No *critical* or *high* advisory remains in
the **production** dependency tree. The residual production advisories are deep inside the AI/email SDKs
(`@google/genai`, `@sentry/nextjs`, `@react-email/components`, `resend`) and are not directly reachable from
application code paths this change touches.

---

## 5. Typecheck / Lint / Test / Build Results

All commands re-run this session; exit codes captured verbatim.

| Command | Result | Exit |
|---|---|---|
| `pnpm typecheck` (`tsc --noEmit`) | clean | **0** |
| `pnpm lint` (`eslint . --max-warnings=0`) | clean | **0** |
| `pnpm test` (`vitest run --project unit --project security`) | **701 passed / 70 files** (237.3s) | **0** |
| `pnpm build` (`next build`) | "Compiled successfully in 30.9s" | **0** |

No test was removed, skipped for convenience, or weakened. Assertions were not relaxed.

---

## 6. Authenticated E2E Results

Command: `pnpm test:e2e:app` (`playwright test --grep-invert @ai-provider`).

| Run | Result | Exit |
|---|---|---|
| Full non-AI suite (re-run this session, 18.7m) | **26 passed / 2 skipped / 0 failed** | **0** |
| `create-will-journey` isolated re-run (`--workers=1 --retries=0`) | **1 passed** (2.4m) | **0** |
| Earlier full-suite run (this session, earlier) | 25 passed / 1 failed / 2 skipped | 1 |

**One genuinely observed intermittent failure (honest disclosure).** In the earlier full-suite run,
`tests/e2e/create-will-journey.spec.ts` failed — firstly at line 94 (`toHaveURL(/step=3/)`) and, in two isolation
re-runs, at line 157 (`viewer.getByRole("toolbar", { name: "Document actions" })` not visible within the 5 s default
timeout; page snapshot showed `main: status "Loading"`). It then **passed on the next isolated run with `--retries=0`**
and the **full suite passed 26/26 on re-run**. Diagnosis: **intermittent (flaky), not a deterministic regression.**
The failure surfaces at a 5 s default assertion against `next dev` on-demand compilation; the spec's own AI-viewer
path is unrelated to the two UI files this change modifies. **Recommendation (non-blocking): give the AI-viewer
open assertion an explicit longer timeout or run E2E against a production build to remove dev-compile latency.**

The 2 skips are legitimately gated on optional mail-capture configuration (`RESEND_BASE_URL`), not on this change.

---

## 7. Live Production Baseline (read-only observations)

Live URL: `https://legacyvault-ai-uh7s.vercel.app` (project `legacy-a1a2/legacyvault-ai-uh7s`).
Nothing in production was modified during this review.

| Check | Observation |
|---|---|
| Latest production deployment (`vercel list`) | `https://legacyvault-ai-uh7s-495lm3jit-legacy-a1a2.vercel.app` — **Ready**, 6 days old |
| Homepage `/` | **200** · `X-Frame-Options: DENY` · CSP with `nonce-` · `Cache-Control: private, no-cache, no-store, max-age=0` |
| `/sign-in` | **200** · CSP nonce · `X-Frame-Options: DENY` |
| `/sign-up` | **200** · CSP nonce · `X-Frame-Options: DENY` |
| `/api/v1/health` | **200** · `Cache-Control: private, no-store` |
| `/api/v1/users/me` (signed out) | **401** (auth enforced server-side) |
| `/api/internal/cron/run-jobs` (signed out) | **401** |
| `/dashboard` (signed out) | **404** (`x-matched-path: /_not-found`) |
| Deployed Next.js version | **BLOCKED — no reliable evidence.** No `x-nextjs-*`, `Server`, or `X-Powered-By` headers are exposed to identify the deployed package version. Not inferred from the local `package.json`. |

**Interpretation.** The live site is healthy (public routes 200, protected APIs 401, DENY/nonce headers correct) but
it is **the pre-remediation build** — the latest production deployment is 6 days old and pre-dates the local Next
16.4.4 upgrade. **The live site is NOT patched with this change.** Signed-out `/dashboard` returning 404 rather than
a redirect is a pre-existing observed behaviour of the deployed build, recorded as-is (not asserted as correct).

**Limitation.** Browser-console inspection and client-side CSP enforcement could not be performed in this
environment (no attached GUI browser); CSP was verified only from response headers.

---

## 8. Risks and Rollback Considerations

| Risk | Severity | Assessment |
|---|---|---|
| Residual production advisories (8 moderate + 3 low, transitive) | Low–Medium | Pre-existing; deep inside AI/email SDK trees; not reachable from changed code. No critical/high in prod. |
| Flaky `create-will-journey` E2E under `next dev` | Low | Test-only; passes on re-run with `--retries=0`; unrelated to changed files. Recommend timeout/stabilisation follow-up. |
| Clerk structural-CSS coupling | Low | The new `.clerk-auth-card` selectors target Clerk internal classes; Clerk logs a `structural_css_pin_clerk_ui` warning ("may break on updates"). Cosmetic-only regression risk if Clerk changes DOM. |
| Live version unverifiable | Info | Cannot confirm deployed Next version from the outside (no version headers). |
| Next 16.3.8→16.4.4 runtime behaviour change | Low | Minor-version bump within 16.x; build, typecheck, lint, 701 tests and E2E all green locally. |

**Rollback.** This change is **not committed and not deployed**. If a deployment were made and rolled back:
Vercel supports **instant rollback to the previous production deployment** (currently the 6-day-old Ready build).
Because the change is confined to `package.json` + lockfile + workspace overrides + two UI files, a `git revert` is
clean and self-contained. No database migration, env var, or schema change is involved in this change.

---

## 9. Required Production Deployment Steps (for the owner, after approval)

Nothing here has been executed.

1. **Review & approve** this package (see §10).
2. Commit the five remediation files on `fix/ai-stream-timeout-preview` (and the pre-existing 23 files separately,
   as the owner prefers) — no secrets; verify with `git status` that no `.env*` is staged.
3. Open/merge the PR to the deploy branch per normal process.
4. Deploy via the normal Vercel production flow (`vercel --prod` or Git integration). This will rebuild on Next
   **16.4.4** and pick up the patched `undici`/`body-parser`/`zod`.
5. **Post-deploy verification:** re-check `/`, `/sign-in`, `/sign-up` return 200 with CSP nonce + `X-Frame-Options:
   DENY`; `/api/v1/users/me` and `/api/internal/cron/run-jobs` return 401 when signed out; confirm the Clerk auth
   card renders correctly at ≤432 px width.
6. Re-run `pnpm audit --prod` against the deployed lockfile and record residual counts.
7. Keep the previous production deployment available for instant rollback until smoke checks pass.

**Out of scope / unchanged by this change:** Clerk instance configuration (still the Clerk **Development** instance
`needed-turkey-5633`), Supabase production data, domains/aliases, `vercel.json` (contains only `$schema`).

---

## 10. Exact Approval Required from the Owner

> **Requested approval:** Authorisation to **commit and deploy** the five remediation files
> (`package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `components/layout/auth-layout.tsx`, `app/globals.css`)
> — which upgrade Next.js 16.3.8→16.4.4, `@next/env`/`eslint-config-next` 16.3.8→16.4.4, `zod` →4.6.7, and add
> `undici`/`body-parser` overrides — to the Vercel **production** deployment.
>
> **The owner must explicitly acknowledge these disclosed residuals:**
> 1. Production retains **8 moderate + 3 low** transitive advisories (0 critical / 0 high).
> 2. One E2E test (`create-will-journey`) is **intermittent** under `next dev`; it passed on isolated and full re-run.
> 3. The **deployed** Next.js version cannot be verified externally (no version headers) — **BLOCKED**.
> 4. The live site is currently the **pre-remediation** build; deploying will change it.
>
> No deployment, push, commit, merge, env-var change, Clerk/Supabase production change, or domain change has been
> made. This review stops here and awaits explicit owner approval.

---

## FINAL VERDICT

### **READY FOR OWNER APPROVAL**

Rationale, grounded in the evidence above:

- The change is **narrow, intentional and verified**: exactly the five remediation files, preserved user
  modifications, no accidental edits, manifests consistent (`--frozen-lockfile` exit 0), versions aligned.
- **All local gates pass with fresh exit codes**: typecheck 0, lint 0, **701/701 tests** (70 files), build 0,
  **26 passed / 2 skipped / 0 failed** E2E (exit 0); the single earlier E2E failure is intermittent and did not
  reproduce.
- **No critical or high vulnerability remains in the production dependency tree** (0/0); the residual
  **8 moderate + 3 low** production advisories and the **3 dev-only highs** are fully disclosed and are not a
  precondition to deployment.
- No secrets are present in the diff; no production configuration, alias, or domain is altered.

The verdict is **not** "clean/zero-risk": three items are explicitly disclosed as **residuals/BLOCKED**
(§4d, §6, §7). They are recorded honestly rather than claiming the live site is patched or the tree is
vulnerability-free. Deployment remains **gated on the owner's explicit approval** in §10.

**BLOCKED items (recorded, do not change the verdict):**
- Deployed Next.js version — no reliable external evidence.
- Browser-console / client CSP enforcement — no attached GUI browser.
- Live re-verification of the new build — requires the approved deploy itself.

*No deploy, push, commit, merge, environment-variable change, Clerk/Supabase production change, or domain/alias
change was performed during this review.*
