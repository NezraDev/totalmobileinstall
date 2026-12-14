# Prompt: a faster request form (about 1 minute)

> **Request:** Customers back out when they see too many fields. Rework the service request form so it feels quick: fewer required screens, the customer's name and phone captured early (so the team can call back even if they don't finish), and every optional detail tucked away. Show unfinished requests in the admin as "Didn't finish".

## Today

4 steps and about 20 visible fields (Service → Vehicle → Your details → Message). Step 2 alone has about 10 (VIN, year, make, model, plate, damage picker, type, size, date, window). Name and phone are asked only at step 3, so anyone who leaves earlier is lost. On a phone the Next button is below the fold.

## New flow: 3 steps

| Step | Title | Asks (required in **bold**) |
|---|---|---|
| 1 | What do you need? | **Service** (one dropdown, the shortest on a phone); **request type**: Book a time · Urgent · Get a quote, with the instant estimate as a smaller fourth option |
| 2 | How do we reach you? | **Full name**, **phone**, **city or neighborhood**, **street address or ZIP** |
| 3 | Vehicle & time | **Year · make · model**; **date and time window** (Book a time only); **email**; then **Send request** |

- **"Add details (optional)"**, collapsed by default on step 3: VIN (auto-fills the vehicle), plate, damage picker and size, photos, message, how you heard about us. It speeds up the quote but never blocks sending.
- **Urgent** keeps step 3 short: vehicle and email only, no calendar.
- Progress shows **"Step 1 of 3 · about 1 minute"**. The Next / Send button stays pinned to the bottom of the screen on phones.
- One **Prefer to call?** phone link on every step.
- The saved draft (survives a refresh), validation, estimate, photos and everything the server receives stay the same.

## Unfinished requests ("Didn't finish")

- When step 2 is completed, the form saves a **lead**: name, phone, location, service and request type. It goes in a new `request_leads` table, never in `requests`.
- Sending the full request marks the lead completed, so it disappears from the list.
- Protected like the form: same-site origin only, rate limited, spam trap, validated on the server.
- **Admin:** a "Didn't finish" list on the Overview page (people with *View requests*): name, phone (tap to call), service, area, when. Each lead can be dismissed (*Edit requests*). Only leads older than 10 minutes show, so people still typing aren't listed.
- Leads older than 30 days are removed automatically by the daily job.

## Done when

- The form has 3 steps; required inputs are only the ones in bold above.
- Leads are saved after step 2, cleared on send, listed and dismissible in admin.
- Works on phones (360px) and desktop; the browser, form and admin tests are updated and pass; `npm run check` and the build pass.
- `supabase/schema.sql` adds `request_leads` (re-run before deploying).
