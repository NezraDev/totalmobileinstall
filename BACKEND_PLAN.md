# Backend Plan: Total Mobile Install

Scan date: 2026-12-13. The sections below are the original plan; **Status** shows what has been built since (on the `testing` branch). `BACKEND_SETUP.md` explains how each built piece works and how to set it up.

## Status (updated 2026-12-13)

| Plan item | Status |
|---|---|
| 4. Save requests in Supabase before emailing, durable rate limits, `ACTION_TOKEN_SECRET` | **Done** |
| 4. Admin page `/admin` | **Done**, and extended: invite-only team with roles (incl. Technician), Board, Calendar, Jobs, request panel, quotes, emails, settings |
| 4. Cloudflare Turnstile | Not built (add only if spam shows up) |
| 4. Delete requests after 12 months | Not built (decision needed) |
| 8.1 Location dropdown | **Done** (static service-area list) |
| 8.2 Vehicle year/make/model and VIN decode (NHTSA vPIC) | **Done** |
| 8.3 Price book | **Done**: admin Settings → Price book (service, glass part, make, low/high, tax, mobile fee). The owner adds prices. |
| 8.4 Instant estimate | **Done**: `/api/estimate`; shown on the form's last step only when every damaged part has a price; saved with the request; **Fill from price book** on admin quotes |
| 9.1 Branch workflow | Work happens on `testing` (not `develop`) |
| 9.2 Step-by-step form | **Done** (4 steps, progress bar, draft kept on refresh) |
| 9.3 Damage picker (flat SVG) | **Done**: windshield, back glass, 4 side windows, 2 quarter glasses, sunroof, 2 mirrors; chip / crack / shattered and size |
| 9.3 3D car | **Done**: a realistic 3D sedan (CC BY 4.0, credited under the car) the customer turns and taps; the flat drawing is the fallback |
| Not in the original plan, built on request | Appointment calendar and owner-editable schedule, quotes with a booking link, confirmations/reminders/review emails, technicians, damage photos |

Answers to the plan's decisions: admin login uses invite-only accounts with roles (not one shared password); database is Supabase; location is the static list; prices are entered later by the owner in the Price book; the damage picker covers all the glass listed above.

## 1. Verdict

**Not pure frontend.** It is a static site plus one serverless function.

- The pages are React 19 + Vite 7, pre-rendered to static HTML by `scripts/build.mjs` into `dist/`, and served by Netlify (`netlify.toml`).
- `netlify/functions/contact.mjs` is a real backend endpoint. It handles `/api/contact` and `/api/request-action`, using the shared logic in `server/contact.mjs`.
- `server/contact.mjs` (when run directly via `npm run start:email`) is only a **local dev server** on port 3001 (`server/contact.mjs:318`, `:353`). Production uses the Netlify Function.
- **Nothing is stored.** Each request is validated, emailed to the team through Resend, and optionally a copy goes to the customer. After that the data only exists in inboxes.

Network calls from the browser:

| Where | What |
|---|---|
| `src/integrations/emailClient.js:67` | `POST /api/contact` (same origin in production) |
| `src/integrations/mapConfig.js:73` | CARTO map tiles (public, read-only) |
| `src/components/layout/Chatbot.jsx` | **No network.** Answers come from local `chatbotKnowledge.js` |

## 2. Current architecture

```mermaid
flowchart LR
  B[Browser: static pages from dist/] -->|POST /api/contact JSON| F[Netlify Function contact.mjs]
  F --> S[server/contact.mjs: CORS, rate limit, honeypot, validation]
  S -->|HTTPS| R[Resend API]
  R --> T[Team inbox]
  R --> C[Customer copy with Urgent / Quotation links]
  C -->|GET/POST /api/request-action?t=encrypted token| F
  B -.-> M[CARTO tiles]
```

## 3. Risks found

| # | Risk | Evidence | Severity |
|---|---|---|---|
| 1 | **Rate limiting is in memory** (`new Map()`). Each serverless instance has its own map, which resets on cold start, so a bot can get around the limits. | `server/contact.mjs:36-47` | Medium |
| 2 | **No storage.** If Resend fails or an email is missed, the lead is lost. There's also no status tracking. | `server/contact.mjs:219-264` | Medium (business) |
| 3 | **The action-link encryption key is derived from `RESEND_API_KEY`.** Rotating the Resend key breaks every outstanding Urgent/Quotation link, and one secret has two jobs. | `server/requestActions.mjs:44`, `server/contact.mjs:62,284` | Low |
| 4 | The honeypot (`website`) is the only bot check. There's no CAPTCHA. | `server/contact.mjs:199` | Low to medium |
| 5 | Personal data (name, phone, email, location, vehicle/VIN/plate) is held only in email. If you add a database, you'll need a retention rule. | `contactValidation.js:9-20` | Note |
| 6 | The site CSP has no `connect-src`. That's fine today, but if the browser ever calls a third-party API directly (for example Supabase), the header must stay permissive or be updated. | `scripts/build.mjs` `_headers` | Note |

Looked at and fine:
- No secrets are tracked in git. Only `.env.example` is committed, and `.env`/`.env.local` are in `.gitignore`.
- `dist/`, `.ssr-build/` and `node_modules/` are not tracked.
- The server validates input with the same shared validation the browser uses, and enforces field length limits.
- CORS is checked against `URL` and `ALLOWED_ORIGINS` (`server/contact.mjs:31-35, 162-165`).
- Customer details in action links are encrypted (AES-256-GCM, expiring after 7 days).

## 4. Proposed backend (smallest useful)

| Feature | Priority |
|---|---|
| Save every request to a database **before** sending the email, so leads survive an email failure | **Must have** |
| Durable rate limit (counted in the database, not in memory) | **Must have** |
| Separate `ACTION_TOKEN_SECRET` env var (fall back to `RESEND_API_KEY` during migration) | **Must have** (tiny) |
| Admin page `/admin`: list requests, set status (new / contacted / booked / closed) | **Must have** |
| Cloudflare Turnstile on the form | Later (only if spam shows up) |
| Auto-delete requests older than 12 months | Later |
| Customer accounts, payments, uploads | **No.** Out of scope per `PRODUCT.md` |

### Endpoints (all in Netlify Functions, same repo)

| Method and path | Who | What |
|---|---|---|
| `POST /api/contact` | Public | Existing. Now also inserts a row, then emails. |
| `GET/POST /api/request-action` | Public via token | Existing. Also sets `urgent`/`quotation` on the stored row. |
| `GET /api/admin/requests?status=` | Admin | List requests, newest first, paginated |
| `PATCH /api/admin/requests/:id` | Admin | Update `status` and `notes` |

### Data schema (Postgres)

```sql
create table requests (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  request_type  text not null,           -- urgent | appointment | quotation
  full_name     text not null,
  phone         text not null,
  email         text not null,
  service_id    text not null,
  vehicle       text not null,           -- includes VIN / plate
  location      text not null,
  preferred_date date,
  message       text,
  status        text not null default 'new', -- new|contacted|booked|closed|spam
  notes         text,
  email_sent    boolean not null default false,
  action_clicked text                    -- urgent | quotation | null
);
create table rate_hits (key text, at timestamptz default now());
create index on rate_hits (key, at);
alter table requests  enable row level security;  -- no public policies:
alter table rate_hits enable row level security;  -- only the service key (server side) can access
```

### New env vars (Netlify → Site settings → Environment variables, scope **Functions**)

| Name | Purpose |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key. **Never** prefix it with `VITE_`. |
| `ACTION_TOKEN_SECRET` | 32+ random bytes, used to encrypt action links |
| `ADMIN_PASSWORD_HASH` | Only if you use the simple-password admin option (see below) |

## 5. Free deployment plan

**Recommendation: keep Netlify Functions and add Supabase (free) as the database.** Netlify Functions are already wired up, so there's no new hosting, and Supabase gives real Postgres plus an admin login for free with no credit card.

Steps for a beginner:

1. Go to supabase.com, sign up with GitHub (no card), and create a project. Pick the region closest to New Orleans, such as US East.
2. In the Supabase SQL Editor, paste the schema above and run it.
3. In Project Settings → API, copy the **Project URL** and the **service_role key**.
4. In the Netlify dashboard → your site → Environment variables, add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `ACTION_TOKEN_SECRET`, all with scope **Functions**. For `ACTION_TOKEN_SECRET`, generate a value with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
5. Put the same values in `.env.local` for local dev. It's already gitignored.
6. Run `npm i @supabase/supabase-js`. It's the only new dependency, and plain `fetch` to the REST API also works if you'd rather add none.
7. Push to `main`. Netlify builds the pages and functions together in one deploy, the same way it does now.
8. Admin login, two options:
   - **A (simplest):** one shared password. `/admin` posts it to a function, the function compares it with `ADMIN_PASSWORD_HASH` and sets an HttpOnly signed cookie.
   - **B:** Supabase Auth magic link restricted to the owner's email. This is better if more than one person needs access.

   Start with A. Mark `/admin` `noindex` and keep it out of the sitemap.

Alternatives considered:
- **Netlify Blobs:** zero new accounts, but it's a key-value store with no queries or sorting, which makes an admin list awkward. Fine if you only want a backup log.
- **Cloudflare Pages + Workers + D1:** generous and free, but it means moving hosting, redirects and headers off Netlify.
- **Vercel + Neon:** also free, but again a hosting migration for no gain here.
- **Render free web service:** sleeps after inactivity, and an always-on server is more to maintain.

## 6. Free-tier limits (check current numbers before launch)

| Service | Free limit (approx.) | What happens at the limit |
|---|---|---|
| Netlify | ~300 credits/month on the newer plans, or 125k function calls and 100 GB bandwidth on legacy plans | The site pauses until the next month. A small local business is far below this. |
| Supabase | 500 MB database, 50k monthly active auth users, 2 projects | **The project pauses after about 7 days with no activity.** A real form submission or a weekly ping prevents it. Data isn't lost, and you restore it from the dashboard. |
| Resend | 3,000 emails/month, 100/day | Sending fails. Because rows are now stored first, the lead is still kept. |
| Cloudflare Turnstile | Free, unlimited | n/a |

**When you'd pay:** only if traffic grows a lot (Netlify), the database passes 500 MB (that's millions of requests), or you need guaranteed no-pause uptime (Supabase Pro, $25/month). For this site, expect $0.

Lock-in is low. The data is standard Postgres (exportable with `pg_dump`), and the functions use the standard `Request`/`Response` API.

## 7. Implementation checklist

1. Add `ACTION_TOKEN_SECRET`, falling back to `RESEND_API_KEY` (`server/requestActions.mjs`, `server/contact.mjs`). Test: the existing `npm run test:email` still passes.
2. Add `server/db.mjs`, a tiny Supabase client that becomes a no-op when the env vars are missing, so local dev and the tests keep working.
3. In `POST /api/contact`, insert the row before sending the email, then set `email_sent` after Resend succeeds. Test: extend `scripts/email-server-check.mjs` with a fake db.
4. Replace the in-memory `limited()` with database-backed counting through `rate_hits`, keeping memory as a fallback. Test: 21st request from one IP returns 429.
5. Make `/api/request-action` record `action_clicked`.
6. Add `netlify/functions/admin.mjs` covering login, list and update, with a cookie session. Test: add a new `scripts/admin-check.mjs` to `npm run check`.
7. Add an `/admin` React page (noindex, excluded from the sitemap and from `check:seo`).
8. Optional: Turnstile widget plus server verification.
9. Deploy and confirm `npm run build`, `npm run check` and `npm run check:seo` all pass. Then submit one real form and see the row in Supabase.

## 8. Form upgrades and instant quote estimate

### Request (cleaned up)

> Upgrade the service request form with:
> 1. **A location dropdown** limited to New Orleans and the 40-mile service area, using a free API or free data.
> 2. **Vehicle make and model dropdowns** from a free API.
> 3. **An instant quote estimate.** The customer enters their vehicle and service details and immediately sees an itemized breakdown (parts, labor, calibration, mobile fee, tax).
> 4. Find out whether a free API shows prices from multiple New Orleans suppliers for a specific part (for example a windshield for a given vehicle). If none exists, propose the best free alternative.
>
> Everything must stay free, work with the Netlify + Supabase plan above, and must not break SEO or the existing form validation.

### 8.1 Location dropdown

**Recommendation: a static list, no API.** The site already has city pages for the service area (commit `f30695b`). Build the dropdown from the same list in `src/content/`, for example New Orleans neighborhoods plus Metairie, Kenner, Gretna, Chalmette, Slidell and so on. It costs nothing, has no rate limits, works offline and can't fail.

Only if you later want **full street-address autocomplete**:

| Option | Free tier | Notes |
|---|---|---|
| **Geoapify Autocomplete** | ~3,000 requests/day, no card | Can be limited to a circle around 2642 Tulane Ave. Easiest choice. |
| Photon (komoot, OpenStreetMap) | Free, fair use | No key. The public server has no uptime guarantee. |
| Nominatim (OpenStreetMap) | Free | **Its usage policy forbids type-ahead autocomplete.** Don't use it for this. |

Call it through a Netlify Function, so the key stays server-only and we can cache results.

### 8.2 Vehicle make, model and VIN

**Use the NHTSA vPIC API**: run by the US government, free, no key, no signup.

| Need | Endpoint |
|---|---|
| Makes | `https://vpic.nhtsa.dot.gov/api/vehicles/GetMakesForVehicleType/car?format=json` |
| Models for a make and year | `.../GetModelsForMakeYear/make/{make}/modelyear/{year}?format=json` |
| **Decode a VIN** | `.../DecodeVinValues/{vin}?format=json` |

Because the form already requires a VIN (commit `f8b66d5`), **VIN decode is the best feature here.** The customer types the VIN and year, make, model and body style fill in automatically. vPIC also returns some safety-feature fields (for example lane departure and forward collision warning) for many vehicles. Those hint that ADAS calibration will be needed after a windshield replacement. Treat these as hints only, because the data is often blank.

Implementation notes:
- Generate the **makes list at build time** into a static JSON file. Fetch models when the customer picks a make, and cache them in a function.
- Keep a free-text "Other / not listed" option and a manual-entry fallback, so the form still works if vPIC is down.

### 8.3 Supplier prices across New Orleans: the honest answer

**There is no free public API that shows prices from multiple suppliers for a specific auto glass part.**

- Industry part numbers and labor times come from **NAGS** (Mitchell), which is a paid license.
- Glass distributors serving New Orleans (for example Pilkington, Mygrant, PGW and other regional wholesalers) only show prices to approved business accounts through dealer portals or by phone. None offer a free public API, and scraping their portals would breach their terms.
- Consumer quote sites don't offer an API either.

**Best free alternative: your own price book in Supabase.**

1. Add a `price_book` table that the owner fills in from their real supplier quotes: service, vehicle class or make/model/year range, part cost, labor, calibration, and supplier name. Several suppliers per item is fine, and the quote uses the cheapest or the preferred one.
2. Edit it from the `/admin` page (section 4).
3. The quote function matches the decoded VIN and chosen service to a row and returns an itemized breakdown.

### 8.4 Instant quote estimate

New endpoint: `POST /api/quote` (public, rate limited, same validation as the request form).

Input: VIN (or year/make/model), service, location, and options (for example rain sensor or heads-up display).
Output, example:

```json
{
  "estimate": true,
  "lines": [
    { "label": "Windshield (OEM-equivalent)", "low": 260, "high": 340 },
    { "label": "Installation labor", "low": 90, "high": 120 },
    { "label": "ADAS camera calibration", "low": 150, "high": 250 },
    { "label": "Mobile service fee", "low": 0, "high": 0 }
  ],
  "tax": { "rate": 0.0945, "low": 47, "high": 67 },
  "total": { "low": 547, "high": 777 },
  "note": "Estimate only. Our team confirms the exact price before any work."
}
```

The numbers above are placeholders. Real ones come from the owner's price book.

Rules:
- **Always show a price range, labeled as an estimate.** `PRODUCT.md` says requests are never confirmed and claims must not be invented. If no price-book row matches, say "We'll send your quote by phone or email" instead of guessing.
- Save each quote with the request (`quote_json` column), so the team sees what the customer was shown.
- **The owner must confirm the tax rate.** Placeholder: Orleans Parish combined sales tax is about 9.45–10%, and it differs in neighboring parishes.

### 8.5 Extra checklist steps

10. Location dropdown from the static service-area list.
11. Build-time makes JSON, a models function and VIN decode, with a manual fallback.
12. `price_book` table and admin editor.
13. `POST /api/quote` and the breakdown display on the form. Test with a fixture price book in a new `scripts/quote-check.mjs`.

## 9. V2 website: branch workflow and damage-picker form

### 9.1 Branch workflow

All V2 work happens on the `develop` branch, created from `main` on 2026-12-13. `main` stays the live site until V2 is approved.

```bash
git checkout develop              # work here
git pull origin develop           # once the branch is pushed
git push -u origin develop        # first push
```

- **Preview:** turn on branch deploys in Netlify (Site configuration → Build & deploy → Branches → add `develop`). Every push then builds a preview at `develop--<site-name>.netlify.app` without touching the live site. Put the Supabase and other secrets in the Netlify env vars with scope **Functions**, and you can give the `develop` deploy context its own values, such as a separate free Supabase project for testing.
- **Feature work:** create small branches from `develop` (for example `feature/damage-picker`), then merge them back into `develop`.
- **Release:** when V2 is approved, open a pull request from `develop` to `main`. Merging it deploys to production.
- Before every merge into `main`, run `npm run build && npm run check && npm run check:seo`.

### 9.2 New request flow (4 steps)

Reference: autoglassnow.com/online-estimate uses Vehicle → Damage → Quote → Schedule. We copy that **flow pattern only**, never its design, text or assets.

1. **Vehicle:** VIN with NHTSA decode, or year/make/model dropdowns (section 8.2).
2. **Damage:** tap the damaged part on a car diagram, then choose damage type (chip, crack, shattered) and size (smaller than a coin, smaller than a dollar bill, larger).
3. **Quote:** price-book estimate range (section 8.4), or "We'll send your quote" if no price matches.
4. **Schedule and contact:** preferred date, location dropdown (section 8.1), name, phone, email, then submit.

Show a progress bar, keep entered data when going back a step, and keep the existing validation and honeypot.

### 9.3 Damage picker

**Version 1: flat car diagram drawn as an SVG (build this).**
- Top-down car outline in our brand colors, designed in-house.
- Clickable parts: windshield, back glass, and the four side windows (driver/passenger, front/rear). Add mirrors, sunroof or quarter glass **only if the owner confirms the business offers them**.
- Each part is a real `<button>` with an `aria-label` (for example "Driver front window"), so keyboards and screen readers work. Tapped parts turn red, with an "×" to undo.
- Selected parts are sent as `damagedParts: ["windshield", "driver_front"]`, checked server-side against an allowed list in `contactValidation.js`.
- Size: under 10 KB, with no new dependency.

**Later, optional: "View in 3D" button.**
- Three.js through `@react-three/fiber` and `@react-three/drei`, with a free car model licensed for commercial use (for example Quaternius or Kenney models; check each model's license).
- Load it only when the button is tapped (`React.lazy`), so the main pages and SEO stay fast. The flat diagram stays the default and the accessible fallback.

### 9.4 Extra checklist steps

14. Turn on `develop` branch deploys in Netlify.
15. Split the form into 4 steps with a progress bar.
16. Flat SVG damage picker, plus `damagedParts`, `damageType` and `damageSize` validation on the browser and server.
17. Save the damage fields in the `requests` table, and add them to the team email.
18. Optional: lazy-loaded 3D viewer.

## Decisions needed from you

1. Admin login: **A** (one password) or **B** (Supabase magic link)?
2. Database: **Supabase** (recommended), or Netlify Blobs if you only want a backup log with no admin page?
3. Location: static service-area list (recommended), or full street-address autocomplete with Geoapify?
4. Instant quote: can the owner provide real prices for the price book? Without them the quote feature can't launch.
5. Damage picker: which glass parts does the business actually service? (mirrors, sunroof, quarter glass?)
