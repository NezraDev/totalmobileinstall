# Prompt: premium redesign of the customer emails

> **Request:** Redesign every email a customer receives, from the quotation request through to the Google review request, in a modern, professional, premium ("VIP") style that still looks like Total Mobile Install. Wherever money is involved, show it as a clear receipt breakdown. Use Poppins for headings and Inter for text. Keep it easy to understand for the customer: one main action per email, nothing confusing.

## Emails in scope (in the order a customer meets them)

| # | Email | Money shown? |
|---|---|---|
| 1 | We received your request | Yes, if the form showed an estimate: **Estimate** receipt (range) |
| 2 | Your quote | Yes: **Quotation** receipt (lines, total) |
| 3 | Quote follow-up ("Still interested?") | Yes: compact receipt (quote no., total) |
| 4 | Appointment confirmed | Yes, if it came from an accepted quote: **Your price** receipt |
| 5 | Appointment time changed | Same as 4 |
| 6 | Appointment reminder (day before) | Same as 4 |
| 7 | Appointment cancelled | No |
| 8 | Thank you / review on Google and Facebook | No |

The team's own new-request email is internal and stays as it is.

## Design direction

- **Premium, calm, confident.** Plenty of white space, thin hairlines instead of boxes everywhere, a deep navy header band, one red call to action. No clutter, no more than one button style per email.
- **Brand colours only:** deep navy `#010b3d` / `#011a82`, royal `#011bca` for links, red `#d30103` for the main button and small accents, cool greys for text and lines. No new colours.
- **Type:** **Poppins** (600/700) for headings, amounts and labels in caps; **Inter** (400/500/600) for body text. Loaded from Google Fonts; the fallback is `Segoe UI, Helvetica, Arial` (Gmail ignores web fonts, so the fallback must look good too).
- **Structure of every email:**
  1. Navy header band: logo on a white plate, a small caps label (e.g. QUOTATION, CONFIRMED), the heading in Poppins, one line of intro.
  2. White body: the facts as label / value rows with hairlines.
  3. Receipt (only where money is involved).
  4. One main button (red, rounded), with at most one quiet text link under it.
  5. "Questions? Call 1-504-207-7742", then a navy footer with the business name, city and website.
- **Receipt style:** a card with a header row (document type + number), meta (date, valid until, prepared for, vehicle, service), item lines with dotted dividers and right-aligned amounts, then a navy **Total** bar with the amount in Poppins. Discounts show as negative lines. Estimates show ranges and say "Estimate".
- **Clarity rules:** the heading says what happened ("Your quote is ready: $519.00"); dates are written out (Tuesday, December 15, 2026); times say New Orleans time; every email works on a phone (single column, text never smaller than 13px, buttons at least 44px tall); every email has a plain-text version with the same facts.
- **Technical:** tables and inline styles (Gmail, Outlook, Apple Mail); dark-mode-safe colours; keep all existing links, wording the tests rely on, and the plain link under booking buttons.

## Done when

- All 8 emails use the new layout; money appears as a receipt wherever it applies.
- Screenshots at desktop (700px) and phone (380px) width look right.
- `npm run check` and the browser tests pass.
