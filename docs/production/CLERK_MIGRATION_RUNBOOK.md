# Clerk Production Migration and Rollback Runbook

**Status:** BLOCKED pending explicit Production configuration approval  
**Last verified:** 2026-11-01  
**Current state:** Production uses the development instance `needed-turkey-5633`
and a `pk_test` publishable key. No migration was performed.

## Preconditions

- Export an access-controlled mapping of `users.clerk_user_id` to the old
  Clerk subject and verified email. Do not use email alone for identity.
- Create an owned-domain Clerk Production instance.
- Configure sign-in/sign-up URLs, allowed origins, callback URLs, email
  verification, password policy, MFA, session lifetime, attack protection, and
  the Clerk webhook endpoint `/api/webhooks/clerk`.
- Configure and validate the new webhook signing secret.

## Cutover

1. Import or create users while preserving the reviewed identity mapping.
2. Update application identity subjects through an approved reversible
   maintenance operation.
3. During a maintenance window, replace only Production-scoped Clerk keys.
4. Require reauthentication; old sessions must be treated as non-portable.
5. Verify sign-in, sign-out, session refresh, protected API access, webhook
   delivery/idempotency, and the preserved synthetic draft.

## Rollback

Restore the previous key pair, webhook secret, and identity mapping. Require
reauthentication. Do not delete either Clerk instance or any user.

**Lockout risks:** switching keys before mapping, duplicate verified emails,
and assuming old sessions survive an instance change.
