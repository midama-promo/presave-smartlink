-- LINK-TO-MIDAMA: align subscriber storage with the notification API.
-- Non-destructive: existing releases and subscriber rows are retained.
create extension if not exists pgcrypto;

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
  last_daily_reminder_sent_on date,
  last_error text,
  created_at timestamptz not null default now()
);

alter table public.release_subscribers add column if not exists preferred_platform text;
alter table public.release_subscribers add column if not exists consented_at timestamptz not null default now();
alter table public.release_subscribers add column if not exists unsubscribed_at timestamptz;
alter table public.release_subscribers add column if not exists reminder_7d_sent_at timestamptz;
alter table public.release_subscribers add column if not exists reminder_24h_sent_at timestamptz;
alter table public.release_subscribers add column if not exists released_sent_at timestamptz;
alter table public.release_subscribers add column if not exists last_daily_reminder_sent_on date;
alter table public.release_subscribers add column if not exists last_error text;
alter table public.release_subscribers add column if not exists created_at timestamptz not null default now();

-- Required for safe per-release duplicate detection and concurrent signups.
create unique index if not exists release_subscribers_release_email_uidx
  on public.release_subscribers(release_id,email);
create unique index if not exists release_subscribers_unsubscribe_token_uidx
  on public.release_subscribers(unsubscribe_token);
create index if not exists release_subscribers_release_idx
  on public.release_subscribers(release_id);
create index if not exists release_subscribers_daily_pending_idx
  on public.release_subscribers(release_id,last_daily_reminder_sent_on)
  where unsubscribed_at is null;

alter table public.release_subscribers enable row level security;
-- Public writes remain server-side through the service-role client. Authenticated
-- admins can inspect/update subscriptions through the existing admin endpoints.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='release_subscribers' and policyname='admins can read release subscribers') then
    create policy "admins can read release subscribers" on public.release_subscribers for select to authenticated
      using (exists(select 1 from public.admin_users where user_id=auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='release_subscribers' and policyname='admins can update release subscribers') then
    create policy "admins can update release subscribers" on public.release_subscribers for update to authenticated
      using (exists(select 1 from public.admin_users where user_id=auth.uid()))
      with check (exists(select 1 from public.admin_users where user_id=auth.uid()));
  end if;
end $$;
