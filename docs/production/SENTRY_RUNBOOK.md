# Sentry Configuration and Verification Runbook

**Status:** CODE READY; Production delivery BLOCKED until approved DSNs exist  
**Last verified:** 2026-11-01

`instrumentation.ts` and `instrumentation-client.ts` initialize Sentry only
when their respective DSN is configured. Both disable default PII and scrub
URLs; browser breadcrumbs are scrubbed as well. Production currently has no
verified Sentry DSN.

## Safe verification

1. Configure DSNs through the approved secret manager, never source control.
2. Trigger one synthetic staging/non-user error.
3. Confirm receipt, release/environment tags, grouping, scrubbing, and alert
   routing.
4. Remove or retain the synthetic event according to the Sentry retention
   policy.

Never include document contents, access tokens, cookies, or real user data.
