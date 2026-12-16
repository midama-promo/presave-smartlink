-- LINK-TO-MIDAMA database setup
create extension if not exists pgcrypto;
create table if not exists public.releases (
 id uuid primary key default gen_random_uuid(),
 slug text unique not null,
 track_name text not null,
 artist_name text not null,
 distributor_name text not null,
 identifier_type text not null check (identifier_type in ('ISRC','UPC')),
 identifier text not null,
 isrc text,
 upc text,
 artwork_url text,
 release_date date,
 status text not null default 'presave' check (status in ('presave','smartlink')),
 presave_links jsonb not null default '{}'::jsonb,
 dsp_links jsonb not null default '{}'::jsonb,
 dsp_status jsonb not null default '{}'::jsonb,
 last_checked_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists releases_status_idx on public.releases(status);
create index if not exists releases_identifier_idx on public.releases(identifier);
alter table public.releases enable row level security;
-- Only authenticated admin accounts may read/write. This is a single-admin starter;
-- add only your own Supabase Auth user to admin_users.
create table if not exists public.admin_users (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admin_users enable row level security;
create policy "admins can read own admin row" on public.admin_users for select to authenticated using (user_id = auth.uid());
create policy "admins can read releases" on public.releases for select to authenticated using (exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "admins can insert releases" on public.releases for insert to authenticated with check (exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "admins can update releases" on public.releases for update to authenticated using (exists(select 1 from public.admin_users where user_id=auth.uid())) with check (exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "admins can delete releases" on public.releases for delete to authenticated using (exists(select 1 from public.admin_users where user_id=auth.uid()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('artwork','artwork',true,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy "public can view artwork" on storage.objects for select using (bucket_id='artwork');
create policy "admins can upload artwork" on storage.objects for insert to authenticated with check (bucket_id='artwork' and exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "admins can update artwork" on storage.objects for update to authenticated using (bucket_id='artwork' and exists(select 1 from public.admin_users where user_id=auth.uid()));

-- Backward-compatible columns for releases created before dual-code support.
alter table public.releases add column if not exists isrc text;
alter table public.releases add column if not exists upc text;

-- Release countdown and email reminders (also available as a migration for existing databases).
alter table public.releases add column if not exists release_time time;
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
  last_daily_reminder_sent_on date,
  last_error text,
  created_at timestamptz not null default now(),
  unique(release_id,email)
);
create index if not exists release_subscribers_release_idx on public.release_subscribers(release_id);
create index if not exists release_subscribers_pending_idx on public.release_subscribers(release_id,unsubscribed_at);
alter table public.release_subscribers enable row level security;
create policy "admins can read release subscribers" on public.release_subscribers for select to authenticated
  using (exists(select 1 from public.admin_users where user_id=auth.uid()));
create policy "admins can update release subscribers" on public.release_subscribers for update to authenticated
  using (exists(select 1 from public.admin_users where user_id=auth.uid()))
  with check (exists(select 1 from public.admin_users where user_id=auth.uid()));
