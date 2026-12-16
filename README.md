# LINK-TO-MIDAMA

Private release-link manager using Next.js + Supabase.

## Included in this version

- Admin creates a permanent public release URL with label/distributor name, track metadata, artwork, and release date. UPC and ISRC are not required by release creation.
- All four post-release streaming destinations (Spotify, Apple Music, YouTube and Deezer) are entered manually by the admin. No automatic catalogue discovery runs.
- Smartlink mode activates only after the scheduled release time and only when all four required URLs are saved in `dsp_links`.
- Existing provider pre-save/pre-add URLs remain stored separately in `presave_links` for compatibility. The countdown and email subscription are the main pre-release experience.
- Existing release records and public slugs are retained. Backward-compatible SQL migrations add separate `isrc` and `upc` columns, release time settings, countdown controls, and email subscribers.
- The scheduled checker processes all release notification records on each run. It sends at most one daily countdown email per subscriber per SAST calendar day and waits for all four manually entered links before sending the final Smartlink email.

## Streaming-link workflow

- The admin manually enters Spotify, Apple Music, YouTube and Deezer URLs. The system does not search catalogues or fill links automatically.
- A public release page remains in Pre-Save/countdown mode before the scheduled release time.
- After the scheduled release time, the page stays in release-pending mode until all four URLs are saved.
- Only when the release time has passed and all four URLs are present does the public page become a Smartlink. The countdown and email signup disappear, and the four listening destinations are displayed.
- Existing pre-save URLs are preserved for backward compatibility.

## Supabase setup

For the existing live database, run these migrations once in Supabase SQL Editor, in order:

1. `supabase/migrations/20261204_release_notifications_countdown.sql` (if not already applied).
2. `supabase/migrations/20261205_daily_countdown_four_link_smartlink.sql`.
3. `supabase/migrations/20261206_make_release_identifiers_optional.sql` (if not already applied).
4. `supabase/migrations/20261207_repair_release_subscribers.sql` (new compatibility repair).

The 20261203 ISRC/UPC migration is legacy only. It is not needed for release creation and must not be re-run as part of this repair.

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
- `SPOTIFY_REDIRECT_URI=https://link.to.midamapromo.co.za/api/spotify/presave/callback`
- `NEXT_PUBLIC_SITE_URL=https://link.to.midamapromo.co.za`

Additional provider variables:
- `RESEND_API_KEY` (required to deliver release reminders)
- `EMAIL_FROM` (defaults to `Mid-Ama Promo <no-reply@midamapromo.co.za>`; the sender domain must be verified in Resend)

## Scheduled notification check

The checker does not run by itself. Keep your existing cron-job.org schedule every 30 minutes. It triggers the endpoint hosted on Render; Resend delivers the emails:

`GET https://link.to.midamapromo.co.za/api/cron/check-releases`

Header:
`Authorization: Bearer YOUR_CRON_SECRET`

The route sends one daily countdown email per subscriber per South African calendar day before release time. After the release time, it waits until all four manually entered URLs exist, then activates Smartlink status and sends one final email containing all four direct links. It tracks the last daily send date and final send timestamp per subscriber. HTTP 200 means the checker ran; inspect the returned notification counts for delivery failures.

## Deployment

1. Run the SQL migration in your existing Supabase project.
2. Add `RESEND_API_KEY` and `EMAIL_FROM` to Render.
3. Deploy this repository.
4. Keep the existing cron-job.org task and exact Authorization header.
5. Open the admin dashboard and check the provider links and subscriber list.
6. Check the cron JSON response for provider errors and notification results.

## Important matching behaviour

- All four required streaming links are entered and verified manually by the admin. No automatic catalogue search is performed.

## Release reminders and countdown

- Public release pages show a live countdown using the scheduled release date and SAST release time.
- Fans can opt in with their email and explicit consent. Their address is stored against that specific release, and a confirmation email is attempted through Resend after the record is saved.
- Reminder schedule: one email per day (SAST calendar day) until release time. After release time, the final email is held until all four manually entered streaming links are available.
- Each email includes a release-page link and an unsubscribe link. Unsubscribing applies to that release.
- Admins can view subscribers and reminder status under each release.
- Add `RESEND_API_KEY` and `EMAIL_FROM` to Render. Do not put these values in cron-job.org.
- The system uses South African Standard Time (`Africa/Johannesburg`, UTC+02:00) for release scheduling.


## Social sharing metadata

Each public `/{slug}` page generates Open Graph and Twitter Card metadata from the matching release record. The release artwork URL is used directly as the preview image; ensure the Supabase `artwork` bucket remains public and that each `artwork_url` is a publicly accessible HTTPS URL. The canonical site URL is configured by `NEXT_PUBLIC_SITE_URL`.

WhatsApp caches previews. After deploying metadata changes, test with a never-before-shared URL or a temporary query-string URL (for example `/{slug}?sharecheck=2`), and allow WhatsApp time to refresh its cache. Re-sharing the identical URL may continue to show an older preview; changing the query string can trigger a fresh scrape but does not guarantee immediate cache invalidation.

## Subscriber repair migration

The public subscription route now checks for an existing `(release_id,email)` subscription before inserting. Active duplicates return success without resetting their notification history; previously unsubscribed records are reactivated. The insert uses only stable core columns, reducing sensitivity to optional legacy columns. Server logs include the failing database stage and Supabase error diagnostics, but never log the submitted email or unsubscribe token.

Run `20261207_repair_release_subscribers.sql` in Supabase SQL Editor. It creates/repairs the subscriber table columns and indexes without deleting existing subscriber rows. The unique `(release_id,email)` index is required for duplicate protection; if the SQL reports duplicate key values while creating that index, stop and inspect duplicate records before proceeding—do not delete subscriber records blindly.

## Render scheduling note

`render.yaml` defines the Next.js web service only; it does not define a Render Cron Job. The existing README schedule is an external cron-job.org task every 30 minutes. Verify that task is enabled and sends `Authorization: Bearer YOUR_CRON_SECRET` to `GET https://link.to.midamapromo.co.za/api/cron/check-releases`. The endpoint is protected and will return 401 without the exact configured secret. Check its JSON response and Render logs after a manual run.
