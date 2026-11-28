# LINK-TO-MIDAMA
Private glass-style pre-save / smartlink manager using Next.js + Supabase.

## Included in this starter
- Private email/password admin login (Supabase Auth; no public signup UI)
- Admin release creation with distributor, track, artist, ISRC/UPC, optional release date, artwork upload
- Per-DSP URL fields for Spotify, Apple Music, YouTube Music, Deezer and Audiomack
- Public release landing pages at `/{slug}`
- Protected cron endpoint for catalogue checks
- Initial Spotify ISRC/UPC catalogue matching adapter
- Supabase SQL schema and storage policies

## Important integration boundary
This is a deployable starter, not a fully integrated five-platform pre-save product. No universal public API exists that lets a third-party site independently create genuine pre-saves across all five DSPs. Spotify's save-to-library API requires each listener's OAuth authorization and a catalogue item; it does not by itself create a pre-release reservation. Apple Music also requires MusicKit/developer and user authorization for library actions. YouTube Music, Deezer and Audiomack require separate verified partner/API capabilities. Until those are approved and implemented, enter provider-issued pre-save URLs in the dashboard. The checker must only switch status when a matching catalogue release is verified.

The included cron endpoint currently checks Spotify by ISRC/UPC. The other four DSP adapters are intentionally not marked as implemented. Do not expose the service-role key or cron secret in browser code.

## Setup
1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase/schema.sql`.
3. In Supabase Authentication, create your own user manually. Disable public signups.
4. In SQL Editor, add your Auth user ID to the admin allowlist:
   ```sql
   insert into public.admin_users(user_id) values ('YOUR_AUTH_USER_UUID');
   ```
5. Copy `.env.example` to `.env.local` and fill in Supabase URL, anon key, service-role key, cron secret and Spotify app credentials.
6. Install dependencies with `npm install`; test locally with `npm run dev`; production build with `npm run build`.
7. Deploy as a Render Web Service using build command `npm install && npm run build` and start command `npm start`.
8. In Render → service → Settings → Custom Domains, add `link-to-midama.2bd.net`. Create the exact CNAME Render displays for host `link-to-midama`; do not guess the target. Verify domain and wait for TLS.
9. Configure a scheduler to call `GET https://link-to-midama.2bd.net/api/cron/check-releases` with header `Authorization: Bearer YOUR_CRON_SECRET`. Start with every 30 minutes; adjust once provider rate limits are known.

## Environment variables
See `.env.example`.

## Before public launch
- Implement proper OAuth flows for actual Spotify and Apple Music pre-save/add-to-library actions.
- Confirm platform partner access and API terms for YouTube Music, Deezer and Audiomack.
- Implement exact UPC matching and per-market verification.
- Add image dimension/format validation, slug collision handling UX, rate limiting and audit logs.
- Add admin-only manual link overrides and per-DSP verification controls.
- Review current platform policies and API access approvals before collecting listener tokens.
