# Admin: what to add next

Scan date: 2026-12-15, branch `testing`. Recommendations only; nothing here is built yet.

## Already in the admin

Sign-in with invite-only accounts and roles (Superadmin, Manager, Editor, Viewer, Technician, Custom) · Overview (counts, pipeline, quotes, how customers found us) · Board (drag between statuses) · All requests and filters · request side panel (next step, details, photos, notes, status, technicians, activity) · Calendar · Jobs (per technician) · quotes with booking links, follow-ups and Declined · appointment confirm / change time / cancel emails · reminders · review requests · automatic statuses (assign → Contacted, finished/missed/expired → Done) · Settings (booking schedule, technicians, price book, display, security) · Team.

## Recommended, in priority order

Each item has a ready-to-use prompt. Priority reflects day-to-day value for the team versus effort.

### 1. Request history log (who changed what)  ·  High value, small
Today the Activity list shows only automatic events (received, quote sent, follow-up, booked, declined, review). It doesn't show who changed the status, who assigned a technician, or who edited notes.

> **Prompt:** Add a request history log. Save an entry for every change to a request (status, technicians, appointment time, quote sent/declined, notes edited, emails sent), with who did it and when, in a new `request_events` table. Show it in the side panel's Activity list, newest first, with the team member's name. Technicians see only events for their own jobs.

### 2. Search and filters on All requests and Board  ·  High value, small
The top search finds name, phone and vehicle. Filters for request type, service, technician, date range and "has photos" would make the lists usable as volume grows.

> **Prompt:** Add filters to All requests and the Board: request type, service, technician, received date range (today, this week, this month, custom) and "has photos". Keep them in the address (e.g. `/admin/board?tech=kentrell-foster`) so a filtered view can be bookmarked and shared.

### 3. Unread / "new since you last looked" markers  ·  Medium value, small
Several people use the admin. A dot on requests that changed since you last opened them avoids missed updates.

> **Prompt:** Show a small dot on requests in the list and Board that are new or changed since the signed-in person last opened them, and a count on the sidebar. Opening a request clears its dot for that person only.

### 4. Customer view (repeat customers)  ·  Medium value, medium
The same phone or email can come back. Grouping a customer's past requests helps with quotes and warranty questions.

> **Prompt:** In the request panel, show "Previous requests from this customer" (matched by phone or email), with date, service and status, each opening that request. Add a Customers page that lists customers with their number of requests and last visit.

### 5. Job completion: photos, work notes and payment  ·  High value, medium
Technicians can mark a job done, but can't attach after-photos or record payment.

> **Prompt:** When a technician marks a job done, let them add up to 4 after-photos (compressed like the customer photos), a short work note, and payment collected (cash, card, insurance, not paid, amount). Show these in the request panel and in a "Done this week" summary on Overview.

### 6. Insurance claim fields  ·  Medium value, small (auto glass specific)
Many windshield jobs go through insurance.

> **Prompt:** Add optional insurance fields to a request (insurance company, policy or claim number, deductible, claim status). Let the customer tick "Paying with insurance" on the request form, and show the fields in the request panel. Include them in the team email.

### 7. Export to spreadsheet  ·  Medium value, small

> **Prompt:** Add an "Export" button on All requests that downloads the current filtered list as a CSV (date, customer, phone, email, service, vehicle, status, technicians, appointment, quote total, payment). Managers and the Superadmin only.

### 8. Text messages (SMS)  ·  High value, needs a paid service
Customers read texts far more than email. Needs a provider such as Twilio (about 1–2¢ per text) and the owner's approval of the cost.

> **Prompt:** Add SMS for appointment confirmation, time changes and the day-before reminder, sent through Twilio when `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` are set. Respect a per-customer "no texts" choice and stop on a STOP reply. Without the settings, email only, as today.

### 9. Omega EDI link-up  ·  Depends on Omega
The website sends Instant estimate visitors to the Omega web quoter, but those quotes stay in Omega and the quoter currently returns 403.

> **Prompt:** Once Omega confirms the web quoter is enabled and whether it offers an API or webhook: (a) if a webhook exists, receive each web quote and create a request in admin with the price, marked "From Omega"; (b) if an API exists, let the Quotation box fetch an Omega price for the vehicle and glass. Keep the Instant estimate page as is until then.

### 10. Housekeeping  ·  Low effort, do once
- **Data retention:** automatically delete or anonymise requests older than 24 months (decide the period first).
- **Spam guard:** add Cloudflare Turnstile to the request form only if spam starts arriving.
- **Supabase keep-alive:** the free project pauses after about a week with no activity; a weekly scheduled ping prevents that.

> **Prompt:** Add a weekly scheduled function that (1) pings Supabase so the free project never pauses and (2) deletes requests, photos and events older than the retention period set in Settings (off by default).

## Suggested order

1 → 2 → 5 → 6 → 3, then 7 and 4. Do 8 once the owner approves the SMS cost, and 9 when Omega replies. Do 10 before going live.
