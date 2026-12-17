# LINK-TO-MIDAMA

Private release-link manager using Next.js + Supabase.

## Included in this version

- Admin creates a permanent public release URL with track metadata, artwork, both ISRC and UPC when available (at least one required), and release date.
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

1. `supabase/migrations/20261203_add_isrc_upc.sql` (if not already applied).
2. `supabase/migrations/20261204_release_notifications_countdown.sql`.
3. `supabase/migrations/20261205_daily_countdown_four_link_smartlink.sql`.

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


## WhatsApp / social sharing previews

Each public release URL generates its own server-side Open Graph and Twitter metadata. The `og:image` and Twitter image point to the same-origin route `/api/og/{slug}`, which fetches that release's stored cover artwork and serves it as a public image response. This avoids relying on a social crawler to fetch a third-party storage URL directly.

- Share the permanent release URL, for example `https://link.to.midamapromo.co.za/your-release`.
- The preview title and description are generated from that release's title, artist and release state.
- The preview image is the exact artwork stored on that release; no separate social image upload is required.
- If the cover artwork is replaced with a new storage URL, the image URL version changes automatically.
- WhatsApp caches link previews independently. After deployment, test a newly created release URL or a URL not previously shared. An already-cached preview may continue showing the previous image for some time.
- Artwork must be publicly fetchable over HTTPS and use JPEG, PNG, WebP or AVIF. The preview endpoint rejects files larger than 10 MB.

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
- Fans can opt in with their email and explicit consent. Their address is stored against that specific release.
- Reminder schedule: one email per day (SAST calendar day) until release time. After release time, the final email is held until all four manually entered streaming links are available.
- Each email includes a release-page link and an unsubscribe link. Unsubscribing applies to that release.
- Admins can view subscribers and reminder status under each release.
- Add `RESEND_API_KEY` and `EMAIL_FROM` to Render. Do not put these values in cron-job.org.
- The system uses South African Standard Time (`Africa/Johannesburg`, UTC+02:00) for release scheduling.

## Resend notification templates

The application sends the published Resend templates by ID. Set these Render environment variables:

- `RESEND_TEMPLATE_CONFIRMATION_ID=5937ef2a-3b60-4496-b5f2-8c397f129b89`
- `RESEND_TEMPLATE_RELEASE_ID=61e30f97-9eed-47dc-97b1-d00e60db930b`
- `RESEND_TEMPLATE_COUNTDOWN_ID=d4c140b3-2c34-4096-b0fc-ebb26307cdf4`

The template variable keys must match the Resend templates: `COVER_IMAGE_URL`, `RELEASE_TITLE`, `ARTIST_NAME`, `RELEASE_URL`, `CUSTOM_UNSUBSCRIBE_URL`; countdown also uses `DAYS_REMAINING` and `RELEASE_DATE`; the final release template also uses `SPOTIFY_URL`, `APPLE_MUSIC_URL`, `YOUTUBE_URL`, `DEEZER_URL`, and `SMARTLINK_URL`. Publish each template after editing it.


## Social sharing previews and browser icon

- Each release slug has server-rendered Open Graph and Twitter metadata pointing to that release's own artwork.
- The social image endpoint is `/api/og/<release-slug>` and serves the cover from the existing artwork URL.
- A version query parameter is derived from the artwork URL so replacing artwork changes the preview image URL.
- Browser assets in `public/` include ICO, SVG, PNG, Apple touch icon, and a web manifest.
- WhatsApp and other platforms cache previews. Use a fresh test URL (for example, append `?sharetest=2`) after deployment if an old preview appears.
- Social preview metadata references the release artwork URL directly; the artwork itself must be publicly reachable without login or expiring authorization.


### WhatsApp / social cover artwork previews

Release-page Open Graph and Twitter metadata now references each release's actual HTTPS artwork URL (resolving relative paths against the canonical site origin). The LM favicon remains browser-tab branding only. After deploying, test a release URL with Facebook Sharing Debugger or WhatsApp; WhatsApp may retain a previously cached preview, so use a fresh query string when testing. Artwork must be publicly accessible without login or expiring authorization.


### WhatsApp/social crawler metadata delivery

The Next.js configuration disables streamed metadata for WhatsApp and common social-preview crawlers (`htmlLimitedBots`). This ensures the per-release Open Graph `og:image` metadata is emitted in the initial HTML response rather than arriving later in a streamed segment that a crawler may miss. The release artwork URL must remain publicly reachable over HTTPS. After deployment, test with a fresh URL query string because WhatsApp caches previews.
