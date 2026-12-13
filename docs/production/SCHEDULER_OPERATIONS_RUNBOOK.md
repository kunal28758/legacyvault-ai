# Scheduler Operations Runbook

**Status:** Code and historical evidence available; current freshness pending  
**Last verified:** 2026-11-01

Inspect, read-only:

- `pg_cron` job schedule and last-run state.
- `pg_net` response status and HTTP code.
- `/api/internal/cron/*` authentication and timeout logs.
- GitHub Actions scheduled workflow runs and job heartbeats.

Expected controls are `CRON_SECRET` authentication, bounded retries,
idempotency keys, failure logging, and duplicate-execution prevention. Do not
manually trigger a mutating Production job during verification. Historical
evidence recorded successful HTTP 200 responses; current freshness still needs
an owner-authorized dashboard/database check.
