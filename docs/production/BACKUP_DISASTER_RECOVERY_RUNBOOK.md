# Backup and Disaster Recovery Runbook

**Status:** Local restore demonstrated; Production managed backup/PITR pending  
**Last verified:** 2026-11-01

## Local rehearsal evidence

`scripts/backup/backup-verify.sh <empty-directory>` completed on 2026-12-14 with
encrypted AES-256 dumps, an isolated no-network restore container, migration
`0016`, and **30/30 public tables matched exactly (19,846 rows restored)**.
Temporary artifacts were removed after verification.

## Production procedure

1. Confirm the Supabase plan, automated backup retention, and PITR availability
   in the owner dashboard.
2. Take an encrypted logical dump to an empty private destination; never write
   plaintext dumps to disk.
3. Store checksums and encrypted artifacts off-platform with restricted access.
4. Restore into an isolated non-Production project, then compare schema,
   constraints, indexes, RLS policies, relationships, and application health.
5. Record RPO/RTO and retain the prior backup until the next verified backup.

The local rehearsal does not prove Production PITR or Storage object backup.
Storage objects, Clerk identities, secrets, and platform configuration require
separate owner-managed recovery procedures.
