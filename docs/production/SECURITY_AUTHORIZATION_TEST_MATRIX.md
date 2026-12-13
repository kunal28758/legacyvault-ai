# Security and Authorization Test Matrix

**Status:** Core plan/snapshot matrix verified locally; full route matrix pending  
**Last verified:** 2026-11-01

Use two synthetic local owners with distinct Clerk-shaped `sub` claims. For
each resource, test owner A against owner B identifiers:

| Resource | Read | Create/update/delete | Signed URL |
|---|---:|---:|---:|
| Will, versions, snapshots | pass | pass | n/a |
| Beneficiaries and assignments | pass | pass | n/a |
| Documents and uploads | pass | pass | required |
| Financial/physical/digital assets | pass | pass | required where applicable |

Assert `403` or non-disclosing `404`, no sensitive response body, and denial at
both the API/service and direct PostgREST/RLS layers. Verify finalized snapshot
immutability and repeated-finalization rejection. Clean up only local fixtures.

Existing local evidence: snapshot/version/finalization isolation passed; the
complete route matrix has not yet been executed.
