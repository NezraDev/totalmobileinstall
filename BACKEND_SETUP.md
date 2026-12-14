# Backend setup (Phase 1)

Phase 1 saves every service request in a free Supabase database, makes rate limits hold across serverless instances, gives email action links their own secret, and adds an admin page at `/admin`.

Everything is optional at runtime: if the Supabase variables are missing, the form keeps working exactly as before (email only).

## 1. Create the database (free, no card)

1. Sign up at supabase.com with GitHub and create a project (region: US East).
2. Open **SQL Editor → New query**, paste `supabase/schema.sql`, click **Run**. (Already ran an older version? Run the whole file again; it's safe to re-run. The appointment calendar needs this: it adds the `preferred_window` column, the one-job-per-window rule and the `site_settings` table for the booking schedule, converts any older bookings to the new window format, adds the columns that remember which confirmation and reminder emails were sent, adds the heard-about-us, technician, quotation, follow-up, review and photo columns, the private `request-photos` storage bucket, the Technician role, and the damage and estimate columns.)
3. Open **Project Settings → API** and copy the **Project URL** and the **service_role** key.

Tip: create a second free project for testing and use it on the `develop` branch deploy.

## 2. Create the secrets

```bash
# Action link secret
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## 3. Add environment variables

In Netlify: **Site configuration → Environment variables**, scope **Functions** (not Builds), so they are never in the browser bundle:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key |
| `ACTION_TOKEN_SECRET` | from step 2 |
| `SUPERADMIN_EMAIL` | the superadmin's email address |
| `ADMIN_PASSWORD` | the superadmin's password, at least 12 characters (or `ADMIN_PASSWORD_HASH` from `npm run admin:hash`) |
| `NETLIFY_BUILD_HOOK_URL` | optional: a Netlify build hook URL, so saving new opening days or hours in admin rebuilds the site |

For local development, put the same values in `.env.local` (gitignored).

## 4. Deploy and verify

1. Push to `develop` and open the branch deploy.
2. Send one test request from the form.
3. In Supabase **Table Editor → requests**, the row is there with `email_sent = true`.
4. Open `/admin`, sign in with `SUPERADMIN_EMAIL` and your password, change the status, and save.

## How it behaves

- **Save first, then email.** If the email fails but the row is saved, the customer still sees "Request received" and the admin page marks it **Email not sent**.
- **Database down?** The form falls back to email-only, and rate limits fall back to memory.
- **Rate limits** are stored as SHA-256 hashes only (no IPs or emails). Old hits are deleted after one day.
- **Action links** emailed before `ACTION_TOKEN_SECRET` existed keep working for their 7 days.
- **Appointment calendar.** Customers pick an open day and a time window in New Orleans time. Each window takes **one job**. A window is held as soon as it's requested (status New or Contacted), stays held once the team marks it **Booked** (confirmed), and is freed again when the request is set to Done or Spam (Done is the status stored as `closed`). A database rule enforces this, so two people can't take the same window even at the same moment; the second person is asked to choose another. `/api/availability` (`server/availability.mjs`) gives the form the schedule and which windows are held. It returns only dates and window times, never customer details. Urgent requests skip the calendar. The admin **Calendar** page shows the month with every held window (closed days are greyed); click a day for its list, and click a name to open the request.
- **Booking schedule (admin → Settings, or Calendar → Booking schedule).** The owner sets the time windows (name, start, end; up to 8, no overlaps), working days, how many days ahead people can book, same-day notice in hours, and closed dates such as holidays. Saving updates the website calendar straight away. It's saved in the `site_settings` table; until something is saved, the defaults in `src/content/schedule.js` are used (Mon–Fri; Morning 7–10, Midday 10–1, Afternoon 1–5; 60 days ahead; 2 hours notice). Superadmins and Managers can edit it; for a Custom role, tick **Edit booking schedule**. A booking stores its window by its times (e.g. `0700-1000`), so changing or removing a window never moves bookings already made; the calendar shows those as "Earlier window" with their original times. The opening hours printed on the website (footer, home, contact and booking pages, the chatbot, and the business data Google reads) follow it too: each Netlify build reads the saved schedule (`scripts/sync-hours.mjs`, through the site's `/api/availability`), and saving a change to the days or hours starts a new build if `NETLIFY_BUILD_HOOK_URL` is set (Netlify → Site configuration → Build & deploy → Build hooks → Add build hook for the branch; copy its URL into that environment variable). Without the hook, the hours update on the next deploy.
- **Appointment emails to the customer.** Marking a request **Booked** (the status menu, or **Confirm & email** in the request's Appointment box) emails the customer a confirmation with the day and window, once per booked time. **Change time** moves the appointment to another day and window (taken windows are greyed out; you can book outside the schedule if needed); a confirmed customer is emailed the new time. **Cancel appointment** closes the request, frees the window and emails the customer. If an email can't be sent, the change is still saved and the toast says so.
- **Technicians.** Admin → Settings → Technicians lists the people who can be assigned (it starts with Calvin Washington and Kentrell Foster). Add, rename or remove people there and click **Save technicians**; it's saved in `site_settings` (key `technicians`). On any request, tick one or several technicians; it saves straight away. Their initials show on the Board card, their names in the Calendar day list, and the customer's confirmation, new-time and reminder emails say "Your technician: …". Removing someone keeps their name on jobs they already had. Editing the team needs the same permission as the booking schedule.
- **"How did you hear about us?"** is an optional question in the request form (Your details step): Website or Google search, Facebook page, Referral (with an optional "Who referred you?") or Other (must be specified). The answer is in the team email and on the request in admin.
- **Quotations.** The request form doesn't show the calendar for Quotation requests (or Urgent ones); the customer books after agreeing to the quote. In admin, a quotation request has a **Quotation** box: type the price lines (a negative amount is a discount) and an optional note, then **Send quotation**. The customer gets a branded email with the breakdown, the total and a **Book your appointment** button to `/book-appointment` (`src/pages/BookAppointment`, not indexed by Google). There they see the quote and pick an open day and time; the time is held, the request becomes an **Appointment** in **New**, and the team gets a "Quote accepted" email. Confirm it as usual with **Confirm & email**. Sending a quote marks the request Contacted. **Update & resend** replaces the link (the old one stops working); links last 30 days and can only book once. **Copy booking link** gives you the link to send another way. Needs `ACTION_TOKEN_SECRET` (already used for email action links). The public endpoints are `/api/quote` and `/api/quote/book` (`server/quote.mjs`); they never return the customer's phone, email or address.
- **Admin addresses.** Every admin page has a plain address, with no `#`: `/admin/overview`, `/admin/board`, `/admin/requests/new`, `/admin/jobs`, `/admin/calendar`, `/admin/settings`. Each request has its own link, `/admin/request/<id>` (**Copy link** in the request panel), which opens it after a refresh or when shared with the team. The browser's Back button closes the panel. Older `#page` links still work. Invite emails keep the one-time token after `#` so it never reaches server logs; the page removes it from the address bar straight away.
- **Review request.** When a **Booked** job is moved to **Done**, the customer gets a thank-you email naming their technician, with **Review us on Google** and **Review us on Facebook** buttons (`googleReviewUrl` and `facebookReviewUrl` in `src/content/business.js`). Once per request; requests that were never booked (declined quotes, cancellations) never get one.
- **Quote follow-up and Declined.** A quote nobody has booked or declined after 3 days gets one "Still interested?" email with the same booking link (daily job, or **Send tomorrow's reminders** on the Calendar). **Customer declined** in the Quotation box moves the request to Done and stops its link. Sending an updated quote allows one more follow-up.
- **Jobs page.** One technician's appointments for a day (Today / Tomorrow / ‹ ›), with time, address (opens Maps), phone and team notes; easy to read on a phone. The technician choice is remembered on that device.
- **Overview numbers.** Quotes sent, booked, waiting and declined with their value, and how customers heard about you.
- **Damage photos.** The request form (last step) takes up to 4 optional photos. They're shrunk on the customer's device before sending: at most 1280 px on the long side, WebP (JPEG on older iPhones), about 150 KB or less each, with location data removed (`src/integrations/photoCompress.js`). The server checks each one again (WebP or JPEG only, 400 KB at most; `server/photos.mjs`), keeps them in the private Supabase Storage bucket `request-photos` (created by `schema.sql`), and attaches them to the team email. In admin they show in the request panel; they're served only to signed-in staff through `/api/admin/requests/<id>/photos/<n>`, never by a public address.
- **Owner and technicians.** The owner (Calvin) is the **superadmin**: set `SUPERADMIN_EMAIL` and `ADMIN_PASSWORD` in Netlify to his email and password. In Settings → Technicians, Calvin is ticked as **Owner**, so his Jobs page opens on his own jobs. Other crew get the **Technician** role (Team → invite → Technician); put the same sign-in email next to their name in Settings → Technicians. A technician sees only **My jobs** (their appointments and urgent jobs, with address, phone, photos and notes), can add notes and **Mark job done** (which sends the review email), and can't see other customers, quotes, prices, settings or the team.
- **Damage picker.** For glass services (windshield repair/replacement, car window replacement), the Vehicle step shows a realistic **3D car**: customers drag to turn it (or use Front / Driver side / Rear / Passenger side / Top) and tap the damaged glass (windshield, back glass, side windows, quarter glass, sunroof, mirrors); a list of named glass buttons does the same for keyboard and screen-reader users. Then chip / crack / shattered and a size. The 3D code (three.js, about 150 KB compressed) and the model (`public/models/sedan.glb`, 1.5 MB) load only when this step opens. The model is "A Red Mid-sized Four-door Sedan, 1990s To Early 2000s" by TopoSphere, generated with Sloyd, **CC BY 4.0**; the credit line under the car is required by that licence, so keep it. Its texture was resized from 2048 to 1024 px. Because the model is one piece with painted windows, `src/components/ui/damageCar3d.js` finds each window on load by position, angle and colour; if you swap in another model, those thresholds need re-measuring. Devices that can't draw 3D, or if the model fails to load, get the flat top-down drawing instead. Optional. It's in the team email ("Damage: …"), the request panel and the Jobs page (`src/content/damage.js`, `src/components/ui/DamagePicker.jsx`).
- **Price book and estimate.** Admin → Settings → **Price book**: lines of service, glass part (or any), make (or any), description and a low–high price, plus sales tax and a mobile fee. A line for one part or one make wins over an "Any" line. On the form's last step the customer sees an itemised **estimated range**, but only when every damaged part has a matching line; otherwise nothing is shown and the team quotes as usual. The estimate shown is saved with the request and listed in the team email. On a quotation, **Fill from price book** fills the quote lines with the high end of each range (adjust before sending). Public endpoint: `POST /api/estimate` (`server/estimate.mjs`), which returns only the matching lines, never the whole price book.
- **Automatic statuses.** Sending a quote moves New → Contacted; Confirm & email moves to Booked; assigning a technician to a New request moves it to Contacted. Every morning (with the reminders, or **Send tomorrow's reminders** on the Calendar) a Booked appointment whose day has passed moves to **Done** and the customer gets the review email; an appointment never confirmed before its day moves to Done; a quote not booked within 30 days moves to Done. Each automatic close adds a dated "[Auto …]" line to the team notes. Statuses can still be changed by hand at any time (`server/reminders.mjs`, `updateStatuses`).
- **Reminder the day before.** `netlify/functions/send-reminders.mjs` runs every day at 16:00 UTC (10 AM New Orleans time in winter, 11 AM in summer) and emails a reminder for each **Booked** appointment tomorrow, once per booked time. Netlify only runs scheduled functions on the published production deploy, not on branch deploys like `testing`; there, use **Send tomorrow's reminders** on the admin Calendar to send them by hand. Emails go through the same sender as the admin emails (Gmail if set up, otherwise Resend).
- **The form keeps its answers** in the browser tab (sessionStorage) for 12 hours, so a refresh doesn't lose them. They are removed once the request is sent.
- **Vehicle lookups** (`/api/vehicles/*`, `server/vehicles.mjs`) call NHTSA vPIC: free, no key, nothing to set up. A complete VIN fills in year, make and model; picking a make and year loads its models. Customer IPs never reach NHTSA. If NHTSA is down, the form lets the customer type the vehicle instead. Limited to 60 lookups per 10 minutes per IP.
- **Admin** sessions last 12 hours and end when the browser closes. With "Remember me" ticked they last 30 days, then the person signs in again. Sessions are stored server-side. Sign-in attempts are limited to 10 per 15 minutes per IP and per email.

## Admin accounts (invite only)

- **Superadmin:** `SUPERADMIN_EMAIL` + `ADMIN_PASSWORD`. Created automatically on first sign-in. It can't be deactivated or changed from the admin page. To change its password, change `ADMIN_PASSWORD` and redeploy. To hand over superadmin, change `SUPERADMIN_EMAIL`; the old superadmin account stops working.
- **Inviting:** Team tab → enter email + role → Send invite. The person opens the link (valid 7 days), sets a password, and confirms with a 6-digit code emailed to them (valid 10 minutes, 5 tries).
- **Email sending:** uses Gmail (`GMAIL_USER` + `GMAIL_APP_PASSWORD`) if set, otherwise Resend. If sending fails, the Team tab shows the invite link to copy and send yourself.
- **Roles:**

| Role | View requests | Edit status & notes | Delete requests | Manage team |
|---|---|---|---|---|
| Viewer | ✓ | | | |
| Editor | ✓ | ✓ | | |
| Manager | ✓ | ✓ | ✓ | ✓ |
| Custom | pick any | | | |

- **Rules:** nobody can change their own account; only the superadmin can change a manager; you can't grant permissions you don't have.
- **Deactivate:** signs the person out immediately; reactivate any time.
- **Forgot password:** "Forgot password?" on the sign-in screen emails a code (not for the superadmin, whose password lives in Netlify). Resetting signs out the account's other sessions.
- **Free-tier note:** Supabase pauses a free project after about a week with no activity. Data is kept, and you resume it from the dashboard.

## Test locally

Fill `.env.local`, run `npm run start:email`, and open http://localhost:3001/admin. Use `npm run dev:all` to run the website (port 5173) at the same time.

## Tests

`npm run test:backend` (also part of `npm run check`) runs everything with fakes: no database, network or email. `npm run test:admin-browser` drives the admin page in Edge: sign-in, invite, email code, roles and deactivation. `npm run test:form-browser` drives the request form in Edge with fake vehicle and contact responses: area dropdown, VIN auto-fill, year/make/model, the typed fallbacks, the appointment calendar (held windows, full days, urgent requests) and keeping the form after a refresh. The admin browser test also checks the Calendar page.
