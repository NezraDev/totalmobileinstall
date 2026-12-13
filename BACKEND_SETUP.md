# Backend setup (Phase 1)

Phase 1 saves every service request in a free Supabase database, makes rate limits hold across serverless instances, gives email action links their own secret, and adds an admin page at `/admin`.

Everything is optional at runtime: if the Supabase variables are missing, the form keeps working exactly as before (email only).

## 1. Create the database (free, no card)

1. Sign up at supabase.com with GitHub and create a project (region: US East).
2. Open **SQL Editor → New query**, paste `supabase/schema.sql`, click **Run**.
3. Open **Project Settings → API** and copy the **Project URL** and the **service_role** key.

Tip: create a second free project for testing and use it on the `develop` branch deploy.

## 2. Create the secrets

```bash
# Action link secret
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
# Admin password hash (use a long password, at least 12 characters)
npm run admin:hash -- "your long admin password"
```

## 3. Add environment variables

In Netlify: **Site configuration → Environment variables**, scope **Functions** (not Builds), so they are never in the browser bundle:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key |
| `ACTION_TOKEN_SECRET` | from step 2 |
| `ADMIN_PASSWORD_HASH` | from step 2 |

For local development, put the same values in `.env.local` (gitignored).

## 4. Deploy and verify

1. Push to `develop` and open the branch deploy.
2. Send one test request from the form.
3. In Supabase **Table Editor → requests**, the row is there with `email_sent = true`.
4. Open `/admin`, sign in, change the status, and save.

## How it behaves

- **Save first, then email.** If the email fails but the row is saved, the customer still sees "Request received" and the admin page marks it **Email not sent**.
- **Database down?** The form falls back to email-only, and rate limits fall back to memory.
- **Rate limits** are stored as SHA-256 hashes only (no IPs or emails). Old hits are deleted after one day.
- **Action links** emailed before `ACTION_TOKEN_SECRET` existed keep working for their 7 days.
- **Admin** sessions last 12 hours. Changing `ADMIN_PASSWORD_HASH` signs everyone out. Login attempts are limited to 10 per 15 minutes per IP.
- **Free-tier note:** Supabase pauses a free project after about a week with no activity. Data is kept, and you resume it from the dashboard.

## Tests

`npm run test:backend` (also part of `npm run check`) runs everything with fakes: no database, network or email.
