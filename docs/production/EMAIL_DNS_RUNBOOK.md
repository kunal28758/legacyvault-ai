# Email and DNS Authentication Runbook

**Status:** Code/configuration names present; sender and delivery pending  
**Last verified:** 2026-11-01

Verify without contacting real users:

1. Confirm the selected provider (Brevo for opted-in flows, Resend fallback)
   and sender identity in a non-Production environment.
2. Verify webhook signature checking, provider message IDs, idempotency,
   retries, bounce handling, and failure logging with a controlled test
   recipient.
3. DNS owner confirms SPF authorization, DKIM signing and alignment, and a
   DMARC policy/reporting address aligned with the sender domain.
4. Confirm Preview and Production scopes do not share credentials.

Environment variable names alone do not prove sender verification or delivery.
No Production email was sent during this audit.
