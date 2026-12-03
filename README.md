# Jeremias & Yasmin Wedding

React and TypeScript invitation, family RSVP, symbolic gift registry and private administration. The guest and administration interfaces use Brazilian Portuguese. The public invitation is shared through a single canonical URL.

## Run locally

Use Node.js 24.

```sh
npm ci
npm run dev
npm test
npm run build
```

Open the URL printed by Vite. With no Supabase credentials, the invitation and the official 48-item registry remain browsable with a local cart. RSVP and checkout cannot persist data in that mode. The server is the only source of success confirmations and checkout totals.

## Provision an isolated Supabase project

1. Create a dedicated project called `jemin-wedding` in the owners' organization. Verify the project reference before linking the CLI. Existing projects are independent of this application.
2. Start with the included migration. It creates the schema, seed catalog, row-level policies, private payment receipts, public media bucket and minute-level maintenance through `pg_cron` when available. Confirm the `wedding-maintenance` cron job is active. Availability also excludes elapsed reservations at read time.
3. Disable public sign-ups and anonymous sign-ins under Authentication. Set a 15-minute access token lifetime where supported. Set the production Site URL to the canonical invitation origin and add the exact production `/admin/login` redirect. Configure SMTP and the production password-reset template using the provider's confirmation URL. Enable TOTP if the owners will use two-step authentication.
4. Create **two separate Auth users** in the dashboard with the owners' chosen email addresses. Use secure passwords or password recovery. Retrieve each generated Auth UUID, then insert the two allowlist entries in SQL Editor. Substitute the real UUIDs through the dashboard.

```sql
insert into public.admin_users (auth_user_id, full_name, role)
values
  ('<JEREMIAS_AUTH_UUID>', 'Jeremias', 'groom'),
  ('<YASMIN_AUTH_UUID>', 'Yasmin', 'bride');
```

Only those two fixed roles are accepted by the schema. An Auth account on its own does not grant administration privileges. Once a verified TOTP factor exists, administrator database access requires a second-factor session.

```sh
supabase link --project-ref <DEDICATED_PROJECT_REF>
supabase db push
supabase functions deploy wedding --no-verify-jwt
```

The order in practice is link, push the migration, configure secrets, deploy the function and then allowlist the created Auth users. The Edge Function performs its own request authentication. Private requests validate the Auth token, the allowlist and the database session using RLS. Public writes use a separate guest capability or a validated Turnstile challenge.

### Configuration

Copy `.env.example` to `.env.local` for local frontend development. Set matching build environment variables at the frontend host.

| Frontend build variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Dedicated project API URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Dedicated project's browser-safe publishable key |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile site key for the invitation's hostname |
| `VITE_PUBLIC_URL` | Canonical HTTPS invitation origin, without any path |

Set these **Edge Function secrets** using the Supabase dashboard or CLI secrets workflow.

| Secret | Value |
| --- | --- |
| `APP_ORIGINS` | Comma-separated list of exact allowed origins including scheme. Use the canonical HTTPS origin in production. |
| `GUEST_TOKEN_SECRET` | Random 32-byte-or-longer secret. Generate a high-entropy value and store it privately. |
| `TURNSTILE_SECRET_KEY` | Secret paired with the Turnstile site key. Allow the hostname in Cloudflare and verify the widget on the deployed site. |

Supabase supplies the project URL and backend and frontend keys to hosted Edge Functions. Keep the backend key and all Edge secrets out of the frontend environment and source control. A backend key is never needed in the browser. Rotating the guest secret preserves already-issued hashed capabilities but changes the derivation for outstanding submission retries.

## Publish the frontend

Build with `npm run build` and publish `dist/` to an HTTPS static host with SPA fallback. The included `vercel.json` serves the app shell on guest and administration routes on Vercel. Cloudflare Pages and Netlify consume the included `_redirects` and `_headers`. If using a host with different conventions, configure route fallback and reproduce the provided security and no-index headers before sharing. The CSP assumes the standard `*.supabase.co` API origin. Update the header for a dedicated API custom domain or local Supabase host if using those. Keep preview host origins outside production unless they are explicitly intended to access the same backend.

Confirm that direct visits to `/presentes`, `/pagamento`, `/agradecimento` and `/admin/login` load. Inspect the Open Graph image at `/brand/og.png` and the invitation preview in WhatsApp. The frontend does not link to administration from guest pages.

## Owners' launch checklist

- [ ] Sign in at `/admin/login` with each account, verify password recovery and optionally enroll an authenticator under Configurações.
- [ ] Upload the couple's hero, secondary, gallery and optional timeline photographs. Add descriptive alternative text and set the gallery display order.
- [ ] Enter the ceremony time and any address, parking, dress code or guest instructions. Open the Google Maps URL yourself and verify it identifies the venue before saving it.
- [ ] Set the RSVP deadline and decide when to open RSVPs. Submit an individual and family RSVP with test contact details and check the administrative totals.
- [ ] Create a real Pix key with the owners' bank. Prefer a random key. Enter its type, the beneficiary name and city, and verify the beneficiary with the bank app before activating checkout. The site validates the key's syntax and generates the BR Code. It does not query the bank's Pix directory.
- [ ] Run a controlled real Pix payment using a deliberately created test gift. Confirm the actual deposit and record its unique bank reference in Contribuições. Archive the test RSVP and hide the test gift afterward.
- [ ] Verify that a receipt appears only for authorized administrators, that the guest-facing order shows the new status, and that the amount is included in the correct PDF.
- [ ] Review the configured retention period. The database anonymizes old RSVP information. Use the retention action in Configurações to remove expired receipt files from private Storage.
- [ ] Copy the invitation under Configurações and share the same URL with all guests. Guest recovery links are personal and are never used as invitation links.

## Data and payment behavior

- RSVP and contribution-only identification use unique group records. Duplicate candidates are flagged using normalized name and phone comparisons.
- Guest capabilities are opaque, hashed at rest and scoped to one group. The recovery link carries its token in the URL fragment, which the app clears before network activity. The guest token stays in session storage. The cart persists locally and stores gift slugs and quantities.
- Order creation and inventory reconciliation use PostgreSQL transactions and a consistent lock. Catalog price and name are copied into immutable order item snapshots. Availability excludes released or expired holds. An accepted receipt keeps any still-active hold during review. A claim submitted after expiry remains reviewable.
- A payment claim is evidence. Only a verified bank transaction counts toward amounts received. Unique bank transaction references prevent double counting. The administrator can record multiple transfers, or close a mismatched order with a reason while retaining the actual verified amount.
- Reports are generated by the authenticated Edge Function. The attendance report excludes telephone numbers, emails, receipts and financial values.
- Brand files are the supplied official originals. The catalog illustrations were generated for this project. The original Serenity reference and personal couple photos were unavailable during implementation. The invitation uses official stationery imagery until photographs are uploaded.

## Verification

`npm test` runs migration and authorization-policy checks in embedded PostgreSQL, exercises direct requests through the Edge HTTP handler, verifies the catalog, validates reservation and reconciliation logic, and verifies Pix formatting and CRC. PostgreSQL fixture roles represent Supabase Auth and Storage. The local request tests do not exercise the hosted gateway, file storage or email service.

Type-check the Edge Function with Deno.

```sh
deno check --node-modules-dir=none supabase/functions/wedding/index.ts
```

Run `node tests/check-api.mjs` against a dedicated staging project after deployment. Set `WEDDING_TEST_URL` and `WEDDING_TEST_PUBLISHABLE_KEY` in the execution environment. The optional `WEDDING_TEST_UNLISTED_JWT`, `WEDDING_TEST_GROOM_JWT`, `WEDDING_TEST_BRIDE_JWT`, `WEDDING_TEST_GUEST_TOKEN_A` and `WEDDING_TEST_ORDER_B` add direct checks for an unlisted Auth account, both admins, and a guest trying to claim a different registration's order. Use dedicated test credentials and clear them after the run.

References: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Edge authentication](https://supabase.com/docs/guides/functions/auth), [Turnstile server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/), [Banco Central Pix specifications](https://www.bcb.gov.br/estabilidadefinanceira/pix-normas).
