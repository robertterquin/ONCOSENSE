-- Lock down Community public views and read-only reference tables (security audit,
-- December 2026). Safe to run twice.
--
-- 1. `questions_public` and `answers_public` inherited `GRANT ALL` to `anon` and
--    `authenticated` via default privileges. Because both are simple single-table views
--    owned by `postgres`, PostgreSQL treats them as directly updatable and deletable,
--    which bypassed base-table RLS and let callers delete posts, edit content/counts, or
--    flip `is_anonymous` to false. Restrict both views to `SELECT` only.

revoke insert, update, delete, truncate, references, trigger
  on public.questions_public, public.answers_public
  from public, anon, authenticated;

grant select on public.questions_public, public.answers_public to anon, authenticated;

-- 2. `public.resources` had an overly broad policy ("Allow admin to manage resources")
--    that allowed any signed-in user (`auth.role() = 'authenticated'`) to modify or
--    delete hotlines, screening centers and financial aid entries. In addition,
--    permissive `USING (true)` policies on `resources`, `self_check_guides` and
--    `prevention_tips` overrode the `is_verified`/`is_active` read filters.

drop policy if exists "Allow admin to manage resources" on public.resources;
drop policy if exists "Public read access to resources" on public.resources;
drop policy if exists "Public read access to self-check guides" on public.self_check_guides;
drop policy if exists "Public read access to prevention tips" on public.prevention_tips;

-- Defense in depth: reference tables are read-only for clients (managed via service_role).
revoke insert, update, delete, truncate, references, trigger
  on public.resources, public.cancer_types, public.self_check_guides, public.prevention_tips
  from public, anon, authenticated;
