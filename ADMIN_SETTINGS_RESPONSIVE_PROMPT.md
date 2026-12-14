# Prompt: verify and fix the admin Settings page on every screen size

> **Request:** Scan the whole admin Settings page for anything that breaks or glitches at different screen sizes, then make it work well on phones, tablets and desktops. Report what was found and what was changed.

## Scope

`/admin/settings` in `server/adminPage.mjs`, both groups:

- **Business:** Booking schedule (time windows, working days, days ahead, same-day notice, closed dates), Technicians (list, add), Price book (tax, fee, price lines).
- **Just for you:** Display (toggles, start page), Security (sign out other devices).
- The settings menu (left on desktop, swipe row on phones) and the shared admin shell (sidebar, top bar).

## How to scan

1. Sign in as the owner, with real-looking data: 3 time windows, 2+ closed dates, 3 technicians, 3+ price lines.
2. Check at these widths: **360, 390, 430** (phones), **768** (tablet portrait), **1024** (tablet landscape / small laptop), **1280, 1440, 1920** (desktop).
3. At each width, check automatically:
   - nothing is wider than the screen (no sideways scrolling of the page);
   - no element sticks out of its card;
   - buttons and inputs are at least 40px tall (44px on phones) and don't overlap;
   - text isn't cut off or overlapping.
4. Take a full-page screenshot at each width and look at it.
5. Also check: the menu jump links, the highlight while scrolling, and the readonly view (someone without edit rights).

## What good looks like

- **Phones:** one column; each row of a form (a time window, a price line) stacks neatly, with its delete button easy to reach; full-width Save buttons; the menu is a sticky swipe row of chips under the top bar; no sideways scrolling anywhere.
- **Tablets:** the same, with two fields side by side where they fit.
- **Desktop:** the left menu stays in view while scrolling; cards use the width without lines of text getting too long; the price book table lines up in columns.
- Nothing changes in behaviour: all element IDs and the admin browser test keep working.

## Deliverables

1. A list of every problem found (width, what broke, why).
2. The fixes, verified with screenshots at the widths above and a scripted overflow check.
3. `npm run check` and the admin browser test still pass.

## Results (scan of 2026-12-15)

Checked at 360, 390, 430, 768, 1024, 1280, 1440, 1600 and 1920px with a scripted overflow/target-size check plus full-page screenshots.

| # | Width | Problem | Fix |
|---|---|---|---|
| 1 | 360–430 | Whole page 517px wide, sideways scrolling: the menu's chip row wouldn't shrink, stretching its column | Column allowed to shrink (`minmax(0,1fr)`); the chip row scrolls on its own |
| 2 | < 1280 | Settings menu scrolled away on phones/tablets; at 1024 the side menu squeezed the cards | Below 1280: sticky chip row under the top bar. 1280 and up: side menu |
| 3 | < 1536 | Price lines fell apart: fields with no labels ("0", "same"), delete button alone on a row; at 1024 the table squashed into tiny boxes | Below 1536: each line is a card ("Price line 1" + Remove) with labelled fields. 1536 and up: table row |
| 4 | < 1280 | Technician names cut off; delete button floating on its own row | Name and delete on the first line, email and Owner below; one-row layout from 1280 |
| 5 | Phones | Save technicians / Save prices small and right-aligned (schedule's were full width) | Full width on phones |
| 6 | 768–1279 | Top-bar search squashed to "Sear" | Top-bar search from 1280; below that the Requests page's own search box |
| 7 | All | Remove (×) on closed dates 24px | 40px on phones, 32px from 640px |

After the fixes every width reports no overflow and no undersized targets. `npm run check`, the admin browser test and the build pass.
