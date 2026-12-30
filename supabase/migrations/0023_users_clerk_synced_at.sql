-- Additive migration: track the last Clerk mirror sync independently of
-- `users.updated_at` so app-side profile/preference edits do not defer missed
-- webhook convergence indefinitely.

alter table public.users
  add column if not exists clerk_synced_at timestamptz;
