-- LINK-TO-MIDAMA: release clock and email reminders.
-- Safe for the existing releases table; existing slugs and links are untouched.
alter table public.releases add column if not exists release_time time;
-- Preserve the old date-only behaviour for releases already in the database.
update public.releases set release_time='00:00:00' where release_time is null;
alter table public.releases alter column release_time set default '12:00:00';
alter table public.releases alter column release_time set not null;
alter table public.releases add column if not exists release_timezone text not null default 'Africa/Johannesburg';
alter table public.releases add column if not exists countdown_enabled boolean not null default true;
alter table public.releases add column if not exists reminders_enabled boolean not null default true;

create table if not exists public.release_subscribers (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.releases(id) on delete cascade,
  email text not null,
  preferred_platform text,
  unsubscribe_token text not null unique,
  consented_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  reminder_7d_sent_at timestamptz,
  reminder_24h_sent_at timestamptz,
  released_sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique(release_id,email)
);
create index if not exists release_subscribers_release_idx on public.release_subscribers(release_id);
create index if not exists release_subscribers_pending_idx on public.release_subscribers(release_id,unsubscribed_at);
alter table public.release_subscribers enable row level security;
-- Public visitors cannot read or write subscriber records directly. Public signup
-- and unsubscribe are handled server-side with the service-role key.
create policy "admins can read release subscribers" on public.release_subscribers for select to authenticated
  using (exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "admins can update release subscribers" on public.release_subscribers for update to authenticated
  using (exists(select 1 from public.admin_users where user_id=auth.uid()))
  with check (exists(select 1 from public.admin_users where user_id=auth.uid()));

alter table public.release_subscribers add column if not exists preferred_platform text;
