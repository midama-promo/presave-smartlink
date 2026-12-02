# LINK-TO-MIDAMA
Private release-link manager using Next.js + Supabase.

## What this version does
- Admin creates a permanent public release URL with track metadata, artwork, ISRC/UPC and release date.
- Admin can add or update **pre-save/pre-add URLs** and **post-release streaming URLs** for each service on an existing release. This is important: a streaming link is not automatically a pre-save link.
- Spotify catalogue matching searches by exact ISRC/UPC in the South African market (`market=ZA`). If Spotify has ingested the upcoming release and the API returns a matching album, the page can offer a genuine Spotify OAuth save action.
- Once the release date has arrived, the page switches to streaming mode when confirmed streaming URLs exist. The public URL remains unchanged.
- The public page no longer labels every missing provider URL as “Waiting for catalogue match”. Spotify says it is waiting for a Spotify catalogue match; other services tell the admin to add a provider URL.

## Important platform limits
A UPC/ISRC is an identifier, not a universal pre-save token. It cannot independently create pre-save actions on every DSP.

- **Spotify:** This project can search the Spotify catalogue by ISRC/UPC and can offer a listener-authorised save when an upcoming album is discoverable. Spotify API app eligibility and user restrictions apply.
- **Apple Music:** A genuine Apple Music pre-add depends on the distributor delivering the release with Apple's pre-add requirements enabled. Add the provider-issued pre-add URL in the admin dashboard when available.
- **YouTube Music, Deezer and Audiomack:** This project does not have approved partner integrations that can create arbitrary pre-saves. Add real provider/distributor URLs manually when available. Do not paste an ordinary streaming URL into the pre-save field.

The app deliberately does not invent links or claim unsupported platforms are integrated.

## Supabase setup
1. Create a Supabase project.
2. Run `supabase/schema.sql` in Supabase SQL Editor.
3. Create the admin user in Supabase Auth and insert its UUID into `public.admin_users`.
4. Configure the public `artwork` storage bucket (created by schema.sql).

No database schema migration is required for this update; it uses the existing `presave_links`, `dsp_links` and `dsp_status` JSON columns.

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

The Spotify app needs the `user-library-modify` scope for the listener save action. Spotify's February 2026 Development Mode changes require an active Premium subscription for the app owner and limit new Development Mode apps to five users. Confirm the app's current access eligibility before public launch.

## Required scheduled catalogue check
The checker is an API route; it does not run by itself. Configure an external scheduler or a Render Cron Job to call it every 30 minutes:

`GET https://link-to.2bd.net/api/cron/check-releases`

Send this header:
`Authorization: Bearer YOUR_CRON_SECRET`

If using Render Cron Jobs, create a separate Cron Job using this repository and branch:
- Build command: `npm install`
- Schedule: `*/30 * * * *` (Render schedules use UTC)
- Command: `node -e "fetch(process.env.NEXT_PUBLIC_SITE_URL + '/api/cron/check-releases', {headers:{Authorization:'Bearer ' + process.env.CRON_SECRET}}).then(async r => { console.log(await r.text()); if (!r.ok) process.exit(1); }).catch(e => { console.error(e); process.exit(1); })"`
- Environment variables: `NEXT_PUBLIC_SITE_URL=https://link-to.2bd.net` and the same `CRON_SECRET` used by the web service.

Render Cron Jobs are a separate service and may incur a charge. Alternatively, use an external scheduler that supports a URL and custom Authorization header. Never call this protected route from public browser code.

## How to fix existing release pages
1. Deploy this updated project.
2. Sign in to `/admin/dashboard`.
3. Find the existing release and expand **Manage platform links**.
4. Paste each service's real pre-save/pre-add URL in the pre-save field and its real public streaming URL in the streaming field.
5. Click **Save platform links**. The same public release URL is retained.
6. Configure Spotify credentials and the scheduled checker if you want automatic Spotify catalogue matching.

## Deploy
Deploy the repository to Render with:
- Build: `npm install && npm run build`
- Start: `npm start`
- Node: 22

## Implementation boundary
- Included: private admin login, Supabase release records, artwork uploads, stable slug URLs, editable provider URLs, Spotify exact UPC/ISRC catalogue matching, Spotify listener OAuth save when an upcoming Spotify album is discoverable, date-aware transition to smartlink mode.
- Not included: automatic Apple Music pre-add creation, YouTube Music pre-saves, Deezer pre-saves or Audiomack pre-saves. Those require provider-issued links or approved partner integrations.
