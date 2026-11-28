# LINK-TO-MIDAMA
Private release-link manager using Next.js + Supabase.

## Current automated workflow
- Admin enters a release title, artist, UPC or ISRC, release date and artwork.
- LINK-TO-MIDAMA creates the permanent public URL immediately (`/{slug}`).
- A protected scheduled checker searches Spotify by exact UPC/ISRC and stores the matching album URL.
- If Spotify exposes the upcoming album before release, the public page offers **Pre-save on Spotify**. The listener authorises Spotify and LINK-TO-MIDAMA saves the album to their Spotify library using the current `PUT /me/library` endpoint.
- Once the scheduled release date has arrived, the page switches to streaming mode for confirmed catalogue links. The URL does not change.

## Important platform limits
A UPC/ISRC is an identifier, not a universal pre-save token. It cannot independently create pre-save actions on every DSP. Spotify pre-save requires a Spotify catalogue album to exist and each listener to authorise saving it. If Spotify has not ingested the upcoming album yet, the page remains a pre-release page and the Spotify pre-save button appears only after a matching album is detected.

Apple Music pre-adds require the release to be delivered with Apple's pre-add requirements enabled by the distributor. YouTube Music, Deezer and Audiomack do not expose a general public API that lets this app create genuine pre-saves for arbitrary releases from UPC/ISRC alone. Add provider-issued pre-save URLs manually when available. The automatic catalogue checker in this build currently supports Spotify only; do not advertise all five DSPs as automatically integrated.

Spotify API access is subject to Spotify's current developer-mode/app access restrictions. In particular, test-account limits and account eligibility can prevent a public audience from using an app until Spotify grants the required access. Check the Spotify Developer Dashboard and current platform policy before public launch.

## Supabase setup
1. Create a Supabase project.
2. Run `supabase/schema.sql` in Supabase SQL Editor.
3. Create the admin user in Supabase Auth and insert its UUID into `public.admin_users`.
4. Configure the public `artwork` storage bucket (created by schema.sql).

## Render environment variables
Set these in Render → Environment:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose in browser code)
- `CRON_SECRET` (long random secret)
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `SPOTIFY_REDIRECT_URI=https://link-to.2bd.net/api/spotify/presave/callback`
- `NEXT_PUBLIC_SITE_URL=https://link-to.2bd.net`

In the Spotify Developer Dashboard, add this exact Redirect URI:
`https://link-to.2bd.net/api/spotify/presave/callback`

The Spotify app needs the `user-library-modify` scope for the listener save action. Spotify's current developer access rules may restrict app users; verify app eligibility and quota before public launch.

## Cron setup
Configure a scheduler to call every 30 minutes:
`GET https://link-to.2bd.net/api/cron/check-releases`

Send header:
`Authorization: Bearer YOUR_CRON_SECRET`

The cron route uses the service-role key server-side. Never call it from public browser code.

## Deploy
Deploy the repository to Render with:
- Build: `npm install && npm run build`
- Start: `npm start`
- Node: 22

## Current implementation boundary
- Working: private admin login, Supabase release records, cover uploads, stable slug URLs, Spotify exact UPC/ISRC catalogue matching, Spotify listener OAuth save when an upcoming Spotify album is discoverable, date-aware transition to smartlink mode.
- Not automatically integrated: Apple Music pre-add, YouTube Music, Deezer, Audiomack. Those require their own supported partner/provider access and cannot be generated from UPC/ISRC alone.
