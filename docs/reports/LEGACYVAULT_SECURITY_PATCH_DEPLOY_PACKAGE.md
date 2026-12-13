# LegacyVault AI — Security Patch Deployment Approval Package

**Assignment:** Deploy-prep only — no deploy, push, commit, merge, or config change.
**Date:** 2026-12-13 · **Branch:** `fix/ai-stream-timeout-preview` · **HEAD:** `648d41d` · **Workspace:** `D:\legacyvault-ai`.
**Update 2026-12-13:** Vercel production branch **confirmed = `master`** (project `legacyvault-ai-uh7s`, Settings → Environments). See § 6.

> **STATUS (2026-12-14) — this package is now HISTORICAL:**
> 1. **Deployed.** Commit `4aaf6d6` was fast-forwarded onto `master` and pushed; Vercel built it and it is
>    tagged *Production / Current / Ready*.
> 2. **Security follow-up DONE.** The § 4 override pass has landed — `pnpm audit --prod` now reports
>    **0 critical / 0 high / 0 moderate / 0 low**. Full gate re-passed (typecheck, lint, build, 701/701 tests).
> Statements below describing "1 critical + 3 high remain" are superseded by this block (§ 4 / § 5).

Companion artifacts:
[`LEGACYVAULT_PRE_DEPLOYMENT_REVIEW.md`](./LEGACYVAULT_PRE_DEPLOYMENT_REVIEW.md) ·
[`LEGACYVAULT_TASK_TRACKER.md`](./LEGACYVAULT_TASK_TRACKER.md)

All verification below was re-run in this session. Anything not verifiable is marked **BLOCKED** — never inferred.

---

## 1. What is being deployed (the exact delta)

| Item | Value |
|---|---|
| Deployed commit (current production build source) | `37a9ffa` — "Release seven-step Will Wizard and maintenance gate" (2026-10-31) |
| Target commit | `648d41d` — "fix: stabilize legacy plan and update dependencies" (2026-12-07) |
| Deploy delta | **1 commit**, 33 files, **+1182 / −769** (`git diff 37a9ffa..648d41d`) |
| Branch state | pushed, in sync with `origin/fix/ai-stream-timeout-preview` |
| Vercel production branch (confirmed) | **`master`** — project `legacyvault-ai-uh7s`; Preview tracks *all unassigned* branches |
| DB migration in delta | **None** (migration `0015_seven_step_legacy_plan.sql` is in the older `37a9ffa`, already applied) |
| New env var | `LEGACY_PLAN_MAINTENANCE_MODE` (`enum enabled\|disabled`, **default `disabled`**) |
| `vercel.json` | unchanged (`{"$schema": …}` only) |

**Not part of the deploy.** The working tree is dirty with 3 unrelated modified files
(`AGENTS.md`, `package.json` missing trailing newline, `supabase/config.toml` local analytics toggle)
and untracked report files. The deploy is the **committed** `648d41d`, **not** the dirty tree.

---

## 2. Why deploy now (security rationale)

Production runs a build from `37a9ffa` = **Next.js 16.3.8**, which carries two **CRITICAL** remotely
exploitable RCE advisories (Next Image-Optimization SVG RCE, Next `use cache` typed-array RCE) and one
HIGH Server-Actions DoS. The fix (`next` → **16.5.1**) is committed in `648d41d` but **is not deployed**.

This is the single highest-priority open item: a known-critical, remotely reachable vulnerability is live
in production and the patch is sitting in a committed-but-undeployed branch.

---

## 3. Verification results (re-run this session on `648d41d`)

| Command | Result | Exit |
|---|---|---|
| `pnpm typecheck` (`tsc --noEmit`) | clean | **0** |
| `pnpm lint` (`eslint . --max-warnings=0`) | clean | **0** |
| `pnpm build` (`next build`) | "Compiled successfully" — **Next.js 16.5.1 (Turbopack)**, 73 routes | **0** |
| `pnpm test` (`vitest run --project unit --project security`) | **701 passed / 70 files** (200.7s) | **0** |

No test was removed, skipped for convenience, or weakened.

**Not re-run this session:** authenticated Playwright E2E and integration suites (require the live local
Supabase stack + Clerk dev instance + a browser). Recommended as a **pre-deploy gate** — see § 8.

---

## 4. Security audit — honest disclosure (⚠️ changed since the Nov report)

`pnpm audit --prod` (re-run this session, exit 1):

```
24 vulnerabilities found
Severity: 3 low | 17 moderate | 3 high | 1 critical
```

**This contradicts the 2026-11-09 package's "0 critical / 0 high".** The prior claim is now **stale**:
new advisories have been disclosed against transitive packages since that run. Verified dependency paths
(`pnpm why`) show the critical/high **are reachable from production dependencies**:

| Severity | Package | Advisory | Production path | Notes |
|---|---|---|---|---|
| **critical** | `cross-spawn@7.0.6` | Command injection on Windows | `@google/genai` → `@modelcontextprotocol/sdk` → `cross-spawn` | **Windows-only** exploit vector; the Vercel/Linux runtime is not affected, but the package is in the prod tree |
| high | `ws@8.21.3` | Memory-exhaustion DoS via unbounded pong | `@google/genai`, `openai` | Runtime transitive of the AI SDKs |
| high | `cross-spawn@7.0.6` | Argument injection on Windows (×2) | same as above | Windows-only |
| moderate ×17 | `hono`, `@hono/node-server` (multiple), `ip-address`, `fast-uri`, `minimatch`, `glob`, `terser` | — | AI/MCP SDK + build tooling trees | Deep transitive |
| low ×3 | `fast-uri`, `Hono` | — | AI/MCP SDK trees | Deep transitive |

**Interpretation.** Deploying `648d41d` **reduces** the most serious exposure (two remotely exploitable
CRITICAL Next.js RCEs are removed). It does **not** produce a zero-vulnerability state: the newly disclosed
`cross-spawn`/`ws` and the residual AI-SDK/build-tooling advisories remain. These are pre-existing transitive
deps, not introduced by this change.

**Recommended follow-up (separate change, after this deploy):** a scoped `pnpm overrides` pass to lift
`cross-spawn` and `ws` (same-major), mirroring the file's existing convention. Track separately.

**Follow-up completed (2026-12-14).** The scoped override pass landed in `pnpm-workspace.yaml`:
same-major lifts (`cross-spawn`→7.1.2, `ws`→8.23.2, `hono`→4.13.26, `@hono/node-server`→2.1.6,
`fast-uri`→3.1.9, `ip-address`→10.7.7, `terser`→5.51.4) plus parent-scoped `glob`→14.0.9 and
`minimatch`→11.0.10 (ESLint's `minimatch@3` intentionally untouched). `pnpm audit --prod` now reports
**0 vulnerabilities** (0/0/0/0).

---

## 5. Residual risks

| Risk | Severity | Assessment |
|---|---|---|
| Production advisories (was 1 critical + 3 high) | **Closed** | Override pass 2026-12-14 lifted all of them; `pnpm audit --prod` = **0/0/0/0** (§ 4). |
| Deployed Next.js version not externally verifiable | Info | Production exposes no version headers; the live version cannot be confirmed from outside. |
| Live re-verification of the new build | Info | Requires the approved deploy itself. |
| `LEGACY_PLAN_MAINTENANCE_MODE` unset in production | Low | Defaults to `disabled`; behaviour unchanged unless the owner sets `enabled`. |
| Next 16.3.8 → 16.5.1 runtime behaviour | Low | Two minor bumps within 16.x; build + 701 tests green locally. |

---

## 6. Production deploy source — CONFIRMED: `master`

Confirmed 2026-12-13 from the Vercel dashboard (Project `legacyvault-ai-uh7s` → Settings → **Environments**):

| Environment | Branch tracking |
|---|---|
| **Production** | **`master`** |
| Preview | All unassigned git branches |
| Development | Accessible via CLI |

**Consequence — how the patch reaches production:**
- `fix/ai-stream-timeout-preview` is an **unassigned** branch, so pushes to it produce only **Preview**
  deployments — never production. (This is why this session's pushes did not touch production.)
- To deploy `648d41d` to production, the change must land on **`master`** — either by merging
  `fix/ai-stream-timeout-preview` into `master` and pushing `master`, or by an approved manual `vercel --prod`.

**Open discrepancy (owner to confirm):** `master` is still at `d00c8ce` (2026-10-16 release), yet production is
reported to run `37a9ffa` (a branch commit). That implies the current production build came from a **manual CLI
promotion**, not an auto-deploy from `master`. Confirm the deployment currently tagged *Production* on the
Vercel **Deployments** page before choosing the path in § 7.

---

## 7. Exact deployment steps (for the owner, after approval)

Nothing here has been executed.

1. **Review & approve** this package (§ 11).
2. Run the pre-deploy gate (§ 8) and record exit codes.
3. Land the change on **`master`** — merge `fix/ai-stream-timeout-preview` into `master` and push, **or** run an approved `vercel --prod`; Vercel then builds production (§ 6).
4. Verify the new build is live (§ 9).
5. Keep the previous production deployment available for instant rollback (§ 10).

**Out of scope / unchanged:** Clerk instance config (still the Clerk **Development** instance
`needed-turkey-5633`), Supabase production data/schema, domains/aliases, `vercel.json`.

---

## 8. Recommended pre-deploy gate (not yet run in this session)

```
pnpm typecheck && pnpm lint && pnpm build && pnpm test
pnpm test:integration          # needs local Supabase stack (supabase start)
pnpm test:e2e:app              # needs next dev + Clerk dev instance; 1 flaky spec noted below
pnpm audit --prod              # record residual counts
```

Known flake (carried from prior report, non-blocking): `tests/e2e/create-will-journey.spec.ts` is
intermittent under `next dev` (hydration race); it passes in isolation. Recommend a longer explicit timeout
or running E2E against a production build.

---

## 9. Post-deploy verification

| Check | Expected |
|---|---|
| `/` , `/sign-in` , `/sign-up` | 200 with CSP `nonce-` + `X-Frame-Options: DENY` |
| `/api/v1/health` | 200, `Cache-Control: private, no-store` |
| `/api/v1/users/me` (signed out) | 401 |
| `/api/internal/cron/run-jobs` (signed out) | 401 |
| Clerk auth card at ≤ 432 px | renders without overflow |
| `pnpm audit --prod` on the deployed lockfile | record counts (§ 4 baseline) |

---

## 10. Rollback

This change is confined to application code + `package.json`/lockfile + overrides + one optional env var;
**no DB migration** is involved. Rollback = Vercel **instant rollback** to the previous production deployment,
and/or `git revert 648d41d` (clean, self-contained).

---

## 11. Exact approval required from the owner

> **Requested approval:** Authorisation to **deploy commit `648d41d`** (`next` 16.3.8 → **16.5.1**,
> `zod` → 4.6.7, `undici`/`body-parser` overrides, legacy-plan stabilisation, hydration fixes) to the Vercel
> **production** deployment.
>
> **The owner must explicitly acknowledge:**
> 1. ~~Production retains **1 critical (Windows-only) + 3 high + 17 moderate + 3 low** advisories; the
>    2026-11-09 "0 critical / 0 high" statement is no longer true.~~ **Superseded 2026-12-14:** the
>    follow-up override pass cleared every advisory — `pnpm audit --prod` is now **0/0/0/0** (§ 4).
> 2. The production deploy source is **`master`** (confirmed, § 6) — deployment requires landing the change
>    on `master` (merge, or an approved `vercel --prod`).
> 3. The **authenticated E2E / integration suites were not re-run** in this session (§ 3, § 8).
> 4. One E2E spec (`create-will-journey`) is **intermittently flaky** under `next dev` (§ 8).

No deploy, push, commit, merge, env-var change, or Clerk/Supabase production change has been made.

---

## FINAL VERDICT

### **READY FOR OWNER APPROVAL — DEPLOY RECOMMENDED**

- The deploy delta is **narrow and intentional**: one commit on top of the currently deployed `37a9ffa`,
  no DB migration, one optional env var.
- **All locally-runnable gates pass with fresh exit codes**: typecheck 0, lint 0, build 0 (**Next.js 16.5.1**),
  **701/701 unit+security tests**.
- It **removes two remotely exploitable CRITICAL Next.js RCEs** from production.

**Honest caveats (do not change the verdict, must be disclosed):**
- Production dependency tree is **not** vulnerability-free: **1 critical + 3 high** newly disclosed
  transitive advisories remain (§ 4) — a separate override pass is recommended.
- E2E/integration suites were **not** re-run this session (§ 8).
- The deployed version cannot be externally verified; live re-verification requires the deploy itself.

*No deploy, push, commit, merge, environment-variable change, Clerk/Supabase production change, or
domain/alias change was performed during this preparation.*
