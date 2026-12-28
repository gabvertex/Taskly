begin;
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text check (length(name) <= 100),
  email text check (length(email) <= 254),
  message text not null check (length(message) between 1 and 5000),
  reason text not null check (length(reason) between 1 and 64)
);
alter table public.support_requests enable row level security;
revoke all on public.support_requests from public, anon, authenticated;
grant select, insert, delete on public.support_requests to service_role;
create index if not exists support_requests_created_idx on public.support_requests (created_at);
commit;
-- Supabase project only. Do not copy support messages into the local archive.
create extension if not exists pg_cron;
select cron.schedule('taskly-support-retention-30d', '15 2 * * *',
  $$delete from public.support_requests where created_at < now() - interval '30 days'$$);
select jobname,active,schedule from cron.job where jobname='taskly-support-retention-30d';
