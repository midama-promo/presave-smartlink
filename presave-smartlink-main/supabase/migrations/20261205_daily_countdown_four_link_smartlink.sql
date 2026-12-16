-- Daily countdown emails: one successful reminder per subscriber per SAST day.
-- Existing subscriber records and their previous release-email history are retained.
alter table public.release_subscribers
  add column if not exists last_daily_reminder_sent_on date;

create index if not exists release_subscribers_daily_pending_idx
  on public.release_subscribers(release_id,last_daily_reminder_sent_on)
  where unsubscribed_at is null;
