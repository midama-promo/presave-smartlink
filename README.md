# LINK-TO-MIDAMA — Cloudflare Workers deployment

This is the existing LINK-TO-MIDAMA Next.js application prepared for Cloudflare Workers. **Application functionality is intentionally preserved.** The only changes in this migration package are deployment/configuration changes: OpenNext adapter, Wrangler configuration, package scripts/dependencies, ignore rules, and deployment documentation.

## Existing Smartlink behaviour — preserved

A release becomes a Smartlink after its scheduled release time has passed and **at least one valid streaming URL** is present in `dsp_links`. Additional platform URLs remain optional. The existing application source uses `hasAnyStreamingLink` for this rule. This package does not replace it with an all-four-links rule.

## What stays in place

- Existing Supabase project, database tables, Auth users, release records and slugs.
- Existing Supabase Storage artwork bucket and artwork URLs.
- Existing Resend account, sender and email templates.
- Existing admin dashboard, public release pages, subscriber signup and unsubscribe.
- Existing countdown and cron checker API route.
- Existing release-page metadata and social preview endpoints.

No database migration is required solely to move hosting. Do not create a new Supabase project, run `supabase/schema.sql`, or change database records for this deployment.

## Cloudflare target

This is a full-stack Next.js App Router application with server-side route handlers. Deploy it as a **Cloudflare Worker using `@opennextjs/cloudflare`**, not as a static Pages export. Cloudflare documents support for Next.js App Router, Route Handlers, SSR and dynamic routes through this adapter.

### GitHub repository

Use the existing repository: `https://github.com/midama-promo/presave-smartlink`

The source files in this ZIP are taken from the top-level project in the uploaded repository archive. That copy retains the existing one-link Smartlink activation logic.

### Cloudflare configuration

- Worker name: `link-to-midama`
- Wrangler config: `wrangler.jsonc`
- OpenNext config: `open-next.config.ts`
- Compatibility flag: `nodejs_compat`
- Compatibility date: `2026-12-31`
- Next.js dev/build: `npm run dev` / `npm run build`
- Cloudflare preview: `npm run preview`
- Deploy: `npm run deploy`

The deploy script runs `opennextjs-cloudflare build` and then deploys the generated Worker. Do not configure a static output folder such as `out`, `build`, or `public`.

## Environment variables and secrets

Copy the exact existing values from the Render service into Cloudflare Worker settings. Do not paste secrets into GitHub or commit `.env` files.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Existing Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Existing Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-side key — secret |
| `NEXT_PUBLIC_SITE_URL` | `https://link.to.midamapromo.co.za` |
| `CRON_SECRET` | Protects the scheduled checker — secret |
| `RESEND_API_KEY` | Resend email API key — secret |
| `EMAIL_FROM` | `Mid-Ama Promo <no-reply@midamapromo.co.za>` |
| `RESEND_TEMPLATE_CONFIRMATION_ID` | Confirmation template ID |
| `RESEND_TEMPLATE_RELEASE_ID` | Final release template ID |
| `RESEND_TEMPLATE_COUNTDOWN_ID` | Countdown template ID |
| `SPOTIFY_CLIENT_ID` | Existing Spotify OAuth client ID, if configured |
| `SPOTIFY_CLIENT_SECRET` | Existing Spotify OAuth secret — secret |
| `SPOTIFY_REDIRECT_URI` | `https://link.to.midamapromo.co.za/api/spotify/presave/callback` |
| `YOUTUBE_API_KEY` | Existing YouTube API key, if configured |
| `AUDIUS_API_KEY` | Optional Audius API key |

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_SITE_URL` must also be available as Workers Builds build variables because Next.js reads public variables during build. Keep service-role, Resend, Spotify and cron credentials as encrypted secrets. If an optional provider key is not used in the existing Render service, it can remain unset.

## Deploy through Cloudflare

1. Open Cloudflare Dashboard → **Workers & Pages** → **Create** → **Workers** → **Import a repository**.
2. Connect GitHub and select `midama-promo/presave-smartlink`.
3. Use the repository root as the project root and the production branch (normally `main`).
4. Ensure the build environment uses Node.js 22 or newer.
5. Add the environment variables and secrets listed above.
6. For Cloudflare Workers Builds, set **Build command** to `npm run build` and **Deploy command** to `npx wrangler deploy`. The `build` script runs the OpenNext adapter build and creates `.open-next/worker.js`. For a local authenticated Wrangler deployment, use `npm run deploy`.
7. First deploy to the Worker `workers.dev` URL and test it before attaching the production domain.

The required sequence is OpenNext build first, then Wrangler deploy. The configured npm scripts and Workers Builds commands above perform that sequence.

## Custom domain

After testing the Worker, open its **Settings → Domains & Routes** and add `link.to.midamapromo.co.za` as a custom domain. Follow the exact DNS instructions shown in your Cloudflare account. Do not guess a CNAME target.

Keep Render running until the Cloudflare Worker and custom domain are verified. Only then should you consider switching traffic or shutting down Render.

## Scheduled countdown checker

The current application exposes this endpoint:

`GET https://link.to.midamapromo.co.za/api/cron/check-releases`

Keep the existing cron-job.org task and its 30-minute schedule. It should send this header:

`Authorization: Bearer YOUR_CRON_SECRET`

Set the same `CRON_SECRET` in Cloudflare Worker secrets and cron-job.org. Do not put the Resend or Supabase keys in cron-job.org. The checker continues to send the existing daily reminders and final Smartlink email according to the application's existing logic.

## Database safety

Moving the hosting provider does not require changing Supabase. No SQL scripts are part of this hosting migration. Keep the current database and storage untouched.
