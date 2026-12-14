-- =============================================================================
-- 0016 — Read-only Advisor & Executor Review links + section comments
--
-- Allows plan owners to share a time-limited, revocable read-only review link
-- (/advisor#t=...) with a legal advisor or executor, and collect section-scoped
-- review notes without exposing vault files, encrypted fields, or write access.
-- =============================================================================

create table public.advisor_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  legacy_plan_id uuid references public.legacy_plans(id) on delete set null,
  advisor_name text not null,
  advisor_email text not null,
  advisor_role text not null default 'LEGAL_ADVISOR'
    check (advisor_role in ('LEGAL_ADVISOR', 'EXECUTOR')),
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index advisor_reviews_user_idx
  on public.advisor_reviews(user_id, created_at desc);

create trigger advisor_reviews_set_updated_at
  before update on public.advisor_reviews
  for each row execute function public.set_updated_at();

create table public.advisor_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.advisor_reviews(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  section_key text not null
    check (section_key in (
      'general',
      'personal-details',
      'family-information',
      'beneficiaries',
      'special-wishes',
      'document-attachments'
    )),
  author_name text not null,
  body text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create index advisor_comments_review_idx
  on public.advisor_comments(review_id, created_at desc);

create index advisor_comments_user_idx
  on public.advisor_comments(user_id, created_at desc);

-- Privilege baseline & RLS
alter table public.advisor_reviews enable row level security;
alter table public.advisor_comments enable row level security;

revoke all on table public.advisor_reviews from public, anon, authenticated;
revoke all on table public.advisor_comments from public, anon, authenticated;

-- Owners can list, create, and revoke their own advisor links (token_hash stays
-- excluded from API responses in the repository projection).
grant select (
  id, user_id, legacy_plan_id, advisor_name, advisor_email, advisor_role,
  expires_at, revoked_at, last_viewed_at, created_at, updated_at
) on public.advisor_reviews to authenticated;
grant insert (
  user_id, legacy_plan_id, advisor_name, advisor_email, advisor_role, token_hash, expires_at
) on public.advisor_reviews to authenticated;
grant update (revoked_at) on public.advisor_reviews to authenticated;

-- Owners can read and resolve/unresolve comments on their own plans.
grant select on public.advisor_comments to authenticated;
grant update (resolved) on public.advisor_comments to authenticated;

create policy advisor_reviews_owner_select
  on public.advisor_reviews for select
  to authenticated
  using (user_id = public.current_user_id());

create policy advisor_reviews_owner_insert
  on public.advisor_reviews for insert
  to authenticated
  with check (user_id = public.current_user_id());

create policy advisor_reviews_owner_update
  on public.advisor_reviews for update
  to authenticated
  using (user_id = public.current_user_id())
  with check (user_id = public.current_user_id());

create policy advisor_comments_owner_select
  on public.advisor_comments for select
  to authenticated
  using (user_id = public.current_user_id());

create policy advisor_comments_owner_update
  on public.advisor_comments for update
  to authenticated
  using (user_id = public.current_user_id())
  with check (user_id = public.current_user_id());
