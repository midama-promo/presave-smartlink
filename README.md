# LINK-TO-MIDAMA

Private release-link manager using Next.js + Supabase.

## Included in this version

- Admin creates a permanent public release URL with track metadata, artwork, both ISRC and UPC when available (at least one required), and release date.
- Three catalogue providers are checked automatically: YouTube Music, Deezer and Audius. Spotify and Apple Music are manually managed streaming destinations.
- Confirmed public streaming URLs are stored in `dsp_links`; the admin can still add or correct links manually.
- Provider pre-save/pre-add URLs remain separate in `presave_links`. Catalogue discovery does not create pre-save actions.
- Spotify and Apple Music are intentionally hidden from the public pre-release platform list; they are available as post-release streaming destinations. Legacy Spotify OAuth routes remain in the repository but are not exposed as a public pre-save option.
- Existing release records and public slugs are retained. Backward-compatible SQL migrations add separate `isrc` and `upc` columns, release time settings, countdown controls, and email subscribers.
- The cron checker processes up to two releases per run, sorted by oldest check. With the existing 30-minute schedule, this caps YouTube search usage at 96 `search.list` calls/day, below the standard 100/day quota. It may take longer to cycle through a large catalogue.

## Provider limitations and costs

- **Spotify and Apple Music:** Neither is shown on the public pre-release page. Add their streaming URLs manually after release.
- **YouTube Music:** The implementation uses the YouTube Data API v3 to search public videos and creates a `music.youtube.com` destination only when title/artist text matches. This is not a dedicated YouTube Music catalogue endpoint and does not prove the upload is an official artist delivery. Review matches in the admin dashboard.
- **Deezer:** The checker attempts the public Deezer track-search endpoint without a paid subscription. Deezer has restricted new API access in recent years; existing access and approval can vary. If Deezer blocks the request, the checker will report an API error and the admin can paste a verified URL. Do not assume new developer access is guaranteed.
- **Audius:** Public read-only track search is used; no credentials are required for the initial integration. An optional `AUDIUS_API_KEY` can be configured later for higher rate limits.

## Supabase setup

For the existing live database, run these migrations once in Supabase SQL Editor, in order:

1. `supabase/migrations/20261203_add_isrc_upc.sql` (if not already applied).
2. `supabase/migrations/20261204_release_notifications_countdown.sql`.

The new migration preserves existing release URLs and data. Existing releases receive a midnight SAST release time to preserve their previous date-only behaviour; new releases default to 12:00 SAST.

For a fresh installation only: run `supabase/schema.sql`, create the admin user in Supabase Auth, and insert its UUID into `public.admin_users`. The schema also creates the public `artwork` storage bucket. Existing installations should use the migrations above, not rerun the full schema.

## Render environment variables

Required existing variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only)
- `CRON_SECRET`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SPOTIFY_REDIRECT_URI=https://link-to.2bd.net/api/spotify/presave/callback`
- `NEXT_PUBLIC_SITE_URL=https://link-to.2bd.net`

Additional provider variables:
- `RESEND_API_KEY` (required to deliver release reminders)
- `EMAIL_FROM` (defaults to `Mid-Ama Promo <no-reply@midamapromo.co.za>`; the sender domain must be verified in Resend)
- `YOUTUBE_API_KEY`
- `AUDIUS_API_KEY`

Deezer currently has no required key in this implementation; if the public endpoint refuses requests, manual verified URLs remain available.

## Scheduled catalogue check

The checker does not run by itself. Keep your existing cron-job.org schedule every 30 minutes. It now also processes release reminders; no new cron job or API key in cron-job.org is needed:

`GET https://link-to.2bd.net/api/cron/check-releases`

Header:
`Authorization: Bearer YOUR_CRON_SECRET`

The route checks at most two due releases per invocation. It also sends the 7-day and 24-hour reminder during their scheduled one-hour windows, then sends the release-day email after the scheduled time once at least one streaming link exists. It tracks sends per subscriber to avoid duplicate emails. It returns notification counts and provider outcomes. HTTP 200 means the checker ran; it does not mean every provider found a match or every email was delivered.

## Deployment

1. Run the SQL migration in your existing Supabase project.
2. Add `RESEND_API_KEY` and `EMAIL_FROM` to Render.
3. Deploy this repository.
4. Keep the existing cron-job.org task and exact Authorization header.
5. Open the admin dashboard and check the provider links and subscriber list.
6. Check the cron JSON response for provider errors and notification results.

## Important matching behaviour

- Spotify automatic catalogue search is disabled; existing saved Spotify links are preserved.
- Deezer tries exact ISRC where the API returns it, then exact track title + artist name. (Deezer does not expose a dependable UPC match in this implementation.)
- YouTube Music search uses title + artist and a relevance query. Since YouTube Data API searches videos rather than a dedicated YouTube Music release catalogue, check that the result is the official release.
- Audius uses exact title + artist matching from public catalogue search.
- Manual links are preserved and are not overwritten by automatic results.
- The system never puts a streaming URL into a pre-save field automatically.

## Release reminders and countdown

- Public release pages show a live countdown using the scheduled release date and SAST release time.
- Fans can opt in with their email and explicit consent. They can optionally select the platform they wanted; the admin can see that preference beside each subscriber. Their address is stored against that specific release.
- Reminder schedule: 7 days before, 24 hours before, and after release once a streaming URL is available. The 7-day and 24-hour checks run within one-hour windows; keep cron-job.org running every 30 minutes.
- Each email includes a release-page link and an unsubscribe link. Unsubscribing applies to that release.
- Admins can view subscribers and reminder status under each release.
- Add `RESEND_API_KEY` and `EMAIL_FROM` to Render. Do not put these values in cron-job.org.
- The system uses South African Standard Time (`Africa/Johannesburg`, UTC+02:00) for release scheduling.
