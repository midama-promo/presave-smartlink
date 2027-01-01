# LINK-TO-MIDAMA

LINK-TO-MIDAMA is the existing Mid-Ama Promo release presave and smartlink website, built with Next.js 15, Supabase, and Resend. This version is prepared to run on **Cloudflare Workers using the OpenNext Cloudflare adapter**.

The application has been kept intact. This is a hosting migration, not a rebuild.

## What is preserved

- Existing Next.js App Router pages, admin dashboard, authentication, and API routes.
- Existing Supabase database, authentication, and Storage artwork bucket.
- Existing release records, permanent slugs, subscriber records, and artwork.
- Public release pages, countdown clock, email signup, daily countdown reminders, unsubscribe links, and final release notification.
- Manually managed Spotify, Apple Music, YouTube Music, and Deezer destinations.
- Smartlink activation after the scheduled release time as soon as **at least one** streaming destination has a non-empty URL. Other destinations are optional and only available links are displayed.
- Existing Open Graph/Twitter metadata and release artwork sharing previews.
- Existing optional Spotify OAuth routes.
- Existing Resend email templates and template IDs.

## Hosting architecture

- **Application hosting:** Cloudflare Workers (OpenNext adapter).
- **Database, authentication, and artwork storage:** existing Supabase project.
- **Email delivery:** existing Resend account.
- **Scheduled notification checks:** existing external cron-job.org task calling the protected API endpoint.

Supabase remains the system of record. This migration does not move, recreate, or delete any Supabase data or storage.

## Node.js and Cloudflare setup

Use Node.js 22 or later.

Install dependencies:

```bash
npm install
```

Local development:

```bash
npm run dev
```

Build the Next.js application:

```bash
npm run build
```

For the Cloudflare-compatible Worker build, run:

```bash
npx opennextjs-cloudflare build
```

Preview in the Cloudflare Workers runtime:

```bash
npm run preview
```

Deploy from a logged-in Cloudflare CLI:

```bash
npx wrangler login
npm run deploy
```

The Wrangler configuration is `wrangler.jsonc`; the OpenNext adapter configuration is `open-next.config.ts`. The Worker name is `link-to-midama`.

## Cloudflare deployment through GitHub

1. Push the contents of this project to the root of the GitHub repository (not inside another nested project folder).
2. In Cloudflare, create a Worker using Workers Builds and connect the GitHub repository.
3. Select the production branch (normally `main`) and set the project root directory to `/`.
4. Set the build command to `npx opennextjs-cloudflare build`.
5. Set the deploy command to `npx opennextjs-cloudflare deploy`.
6. Use Node.js 22 for the build environment.
7. Add all required variables and secrets listed below to the Worker and to the build environment where required. `NEXT_PUBLIC_*` values must be present during the build as well as at runtime.
8. Deploy first to the temporary `workers.dev` address and test before connecting the production hostname.

Do not use Cloudflare Pages static export for this project. It contains server-rendered pages and server-side API routes.

## Environment variables

Configure these values in Cloudflare Worker Settings → Variables and Secrets. Add public values as ordinary variables and sensitive values as encrypted secrets.

| Variable | Type | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | Variable | `https://link.to.midamapromo.co.za` |
| `NEXT_PUBLIC_SUPABASE_URL` | Variable | Existing Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Variable | Existing Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Existing Supabase service-role key |
| `CRON_SECRET` | Secret | Random secret used to protect the scheduled checker |
| `RESEND_API_KEY` | Secret | Existing Resend API key |
| `EMAIL_FROM` | Variable | `Mid-Ama Promo <no-reply@midamapromo.co.za>` |
| `RESEND_TEMPLATE_CONFIRMATION_ID` | Variable | Existing confirmation template ID |
| `RESEND_TEMPLATE_RELEASE_ID` | Variable | Existing final release template ID |
| `RESEND_TEMPLATE_COUNTDOWN_ID` | Variable | Existing countdown template ID |
| `SPOTIFY_CLIENT_ID` | Variable, optional | Only if Spotify OAuth pre-save is used |
| `SPOTIFY_CLIENT_SECRET` | Secret, optional | Only if Spotify OAuth pre-save is used |
| `SPOTIFY_REDIRECT_URI` | Variable, optional | `https://link.to.midamapromo.co.za/api/spotify/presave/callback` |

The existing template IDs are already included in `.env.example`. Do not expose service-role keys, Resend keys, Spotify client secrets, or the cron secret in browser code, GitHub, or cron-job.org.

## Existing Supabase project

For a hosting-only migration:

- Keep using the existing Supabase project and its current database.
- Keep the existing Supabase Auth users and admin records.
- Keep the existing `artwork` Storage bucket and its current files.
- Do **not** rerun `supabase/schema.sql` against the live database.
- Do **not** rerun migrations that have already been applied.
- No Supabase migration is required solely because the application hosting is changing.

The SQL files under `supabase/` are retained as the project's schema and migration history. They are not deployment steps for this hosting change.

## Scheduled email notifications

The scheduled checker is an authenticated API route:

```text
GET https://link.to.midamapromo.co.za/api/cron/check-releases
Authorization: Bearer YOUR_CRON_SECRET
```

Keep the existing cron-job.org task configured to call this endpoint approximately every 30 minutes. After the Cloudflare deployment is tested and the custom domain is connected, update the cron task URL if it was pointing at the old host. Keep the same `CRON_SECRET` value in Cloudflare and cron-job.org.

The checker:
- Sends no more than one daily countdown reminder per subscriber per South African calendar day before release.
- Waits until the scheduled release time and at least one streaming URL is present before activating the Smartlink.
- Sends one final email containing the permanent release page URL and whichever streaming destinations are available.
- Respects per-release unsubscribe requests.

The Resend API key stays in Cloudflare as a secret. It must never be placed in cron-job.org.

## Custom domain

Do not change production DNS until the temporary Cloudflare Worker URL has been tested.

After successful testing, add `link.to.midamapromo.co.za` as a custom domain for the `link-to-midama` Worker in Cloudflare. Follow the DNS instructions Cloudflare displays for the domain's current DNS provider. Do not delete or change unrelated DNS records.

The Spotify redirect URI, if Spotify OAuth is enabled, must match the redirect URI registered in the Spotify developer dashboard exactly.

## Pre-production test checklist

Before switching the production hostname, test on the temporary Worker URL:

- Home page loads.
- Admin login and dashboard load.
- Existing releases can be read and edited.
- Cover artwork loads from the existing Supabase Storage bucket.
- A presave page displays its countdown and email signup before release.
- Subscriber signup stores the email in the existing Supabase database.
- Confirmation and countdown emails are sent through Resend.
- Unsubscribe links work.
- After the release time, adding one streaming URL is enough to activate the Smartlink.
- Only the available streaming destinations are displayed.
- The scheduled checker accepts the correct bearer secret and rejects an incorrect one.
- Release artwork and metadata appear in social link previews.

Keep the existing deployment available until all tests pass and the production hostname is working on Cloudflare. Do not delete the old deployment or change the live database as part of this preparation.

## Project files

- `wrangler.jsonc` — Cloudflare Worker configuration.
- `open-next.config.ts` — OpenNext Cloudflare adapter configuration.
- `.nvmrc` — Node.js 22.
- `.env.example` — required environment variable names and placeholders.
- `supabase/` — retained database schema and migration history.
