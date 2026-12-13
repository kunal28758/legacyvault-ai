# Production Deployment and Rollback Runbook

**Status:** Prepared; deployment requires explicit approval  
**Last verified:** 2026-11-01

## Pre-deploy

- Review the complete diff and `git diff --check`.
- Run unit/security, integration, typecheck, lint, build, and focused browser
  checks against the exact release candidate.
- Confirm no secrets, migrations, protected files, or unrelated work are
  included.

## Deploy and verify

Deploy only after approval. Verify the deployment is Ready, the canonical
alias serves the intended commit, `/api/v1/health` is healthy, and protected
authentication, dashboard, Wizard, Asset Vault, storage authorization,
scheduler, email, Sentry, and browser console checks pass.

## Rollback

Point traffic back using the platform's approved rollback procedure without
deleting the prior deployment. Re-run health and authentication checks. Do not
change aliases or protection settings without separate approval.
