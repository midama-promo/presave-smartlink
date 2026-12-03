# LINK-TO-MIDAMA

Private release-link manager using Next.js + Supabase.

## Included in this version

- Admin creates a permanent public release URL with track metadata, artwork, both ISRC and UPC when available (at least one required), and release date.
- Four catalogue providers are checked: Spotify, YouTube Music, Deezer and Audiomack.
- Confirmed public streaming URLs are stored in `dsp_links`; the admin can still add or correct links manually.
- Provider pre-save/pre-add URLs remain separate in `presave_links`. Catalogue discovery does not create pre-save actions.
- Existing Spotify listener OAuth pre-save flow is preserved.
- Existing release records and public slugs are retained. One small backward-compatible SQL migration adds separate `isrc` and `upc` columns.
- The cron checker processes up to two releases per run, sorted by oldest check. With the existing 30-minute schedule, this caps YouTube search usage at 96 `search.list` calls/day, below the standard 100/day quota. It may take longer to cycle through a large catalogue.

## Provider limitations and costs

- **Spotify:** No separate API subscription is assumed. Spotify Development Mode has current eligibility and user restrictions; the app owner needs Premium and new Development Mode apps are limited to five users under Spotify's February 2026 changes. Check eligibility before relying on listener pre-save for a public audience.
- **YouTube Music:** The implementation uses the YouTube Data API v3 to search public videos and creates a `music.youtube.com` destination only when title/artist text matches. This is not a dedicated YouTube Music catalogue endpoint and does not prove the upload is an official artist delivery. Review matches in the admin dashboard.
- **Deezer:** The checker attempts the public Deezer track-search endpoint without a paid subscription. Deezer has restricted new API access in recent years; existing access and approval can vary. If Deezer blocks the request, the checker will report an API error and the admin can paste a verified URL. Do not assume new developer access is guaranteed.
- **Audiomack:** The checker uses the Audiomack Data API search endpoint, which documents OAuth 1.0a. Consumer credentials are required; user access-token credentials are optional for public catalogue reads. Request developer credentials from Audiomack. No paid subscription is assumed, but API access is not guaranteed.
- None of these integrations automatically creates a provider pre-save/pre-add URL. Add only genuine provider-issued pre-save URLs in the separate pre-save fields.

## Supabase setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in Supabase SQL Editor.
3. Create the admin user in Supabase Auth and insert its UUID into `public.admin_users`.
4. Configure the public `artwork` storage bucket (created by schema.sql).

For an existing project, run `supabase/migrations/20261203_add_isrc_upc.sql` once in Supabase SQL Editor before deploying. It adds `isrc` and `upc` columns and backfills the old single identifier. Fresh installations can use the updated `supabase/schema.sql`.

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
- `YOUTUBE_API_KEY`
- `AUDIOMACK_CONSUMER_KEY`
- `AUDIOMACK_CONSUMER_SECRET`
- Optional `AUDIOMACK_ACCESS_TOKEN` and `AUDIOMACK_ACCESS_TOKEN_SECRET`

Deezer currently has no required key in this implementation; if the public endpoint refuses requests, manual verified URLs remain available.

## Scheduled catalogue check

The checker does not run by itself. Keep your existing cron-job.org schedule every 30 minutes:

`GET https://link-to.2bd.net/api/cron/check-releases`

Header:
`Authorization: Bearer YOUR_CRON_SECRET`

The route checks at most two due releases per invocation. It will return per-provider outcomes (`matched`, `not-found`, `not-configured`, or `api-error`). HTTP 200 means the checker ran; it does not mean every provider found a match.

## Deployment

1. Add the additional environment variables in Render.
2. Deploy this repository.
3. Keep the existing cron-job.org task and exact Authorization header.
4. Open the admin dashboard and inspect the four provider rows.
5. Check the cron JSON response for provider errors and match results.

## Important matching behaviour

- Spotify tries the stored ISRC and UPC independently for exact identifier lookup.
- Deezer tries exact ISRC where the API returns it, then exact track title + artist name. (Deezer does not expose a dependable UPC match in this implementation.)
- YouTube Music search uses title + artist and a relevance query. Since YouTube Data API searches videos rather than a dedicated YouTube Music release catalogue, check that the result is the official release.
- Audiomack uses title + artist search.
- Manual links are preserved and are not overwritten by automatic results.
- The system never puts a streaming URL into a pre-save field automatically.
