# LegacyVault AI

Security-first legal-tech platform for organizing, encrypting, and transferring digital and physical legacy records to authorized beneficiaries.

## Stack

- **App**: Next.js 16 (App Router, `proxy.ts`), React 19, TypeScript, Tailwind CSS v4
- **Auth**: Clerk (Third-Party Auth into Supabase, TOTP/backup MFA step-up & reverification)
- **Database & Storage**: Supabase PostgreSQL (RLS + `service_role`-only guarded RPC wrappers, migrations `0001`–`0024`) + private Storage buckets
- **Email & Jobs**: Resend / Brevo, optional Twilio SMS/WhatsApp reminders, GitHub Actions scheduled cron runner (`production-jobs.yml`)
- **Hosting**: Vercel (`bom1` / Mumbai)

## Key Commands

```bash
pnpm install
pnpm env:check          # Validate local env groups
pnpm db:start           # Start local Supabase stack
pnpm db:reset           # Apply migrations 0001–0024 locally
pnpm dev                # Start dev server

pnpm typecheck          # tsc --noEmit
pnpm lint               # eslint . --max-warnings=0
pnpm test               # Vitest unit + security boundary suites
pnpm test:integration   # Vitest integration tests (local Supabase)
pnpm test:e2e:app       # Playwright E2E journeys
pnpm build              # Production build
```

## Documentation

- [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Architecture Decisions](docs/ARCHITECTURE_DECISIONS.md)
- [Documentation Map](docs/README.md)
- [Constitution](.specify/memory/constitution.md)
- [Baseline Spec](specs/001-baseline-product-spec/)
