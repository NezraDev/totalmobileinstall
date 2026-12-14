// Every email a customer receives, in one premium Total Mobile Install layout
// (see EMAIL_REDESIGN_PROMPT.md): request received, quote, quote follow-up,
// appointment confirmed / changed / reminder / cancelled, and the review request.
//
// Layout: navy header band (logo, small-caps label, Poppins heading, one line of
// intro) · white body with label/value rows on hairlines · a receipt wherever
// money is involved · one red button (and at most one quiet link) · "Questions?"
// line · navy footer. Poppins for headings and amounts, Inter for text, with
// system fallbacks for Gmail, which ignores web fonts. Tables + inline styles.
import { business } from '../src/content/business.js';
import { findService } from '../src/content/services.js';
import { windowText } from '../src/content/schedule.js';
import { requestTypes } from '../src/integrations/contactValidation.js';
import { BLUE, INK, LINE, MUTED, NIGHT, RED, SITE_ORIGIN, escapeHtml, formatPreferred } from './requestEmail.mjs';

const SANS = "Inter, 'Segoe UI', Helvetica, Arial, sans-serif";
const HEAD = "Poppins, 'Segoe UI', Helvetica, Arial, sans-serif";
const PAGE = '#eef1f7';
const HAIR = '#e6e9f2';
const SOFT = '#f6f8fc';

const firstNameOf = (row) => String(row.full_name || row.fullName || '').trim().split(/\s+/)[0] || 'there';
const serviceName = (id) => findService(id)?.name || id;
export const usd = (cents) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export const range = (low, high) => (low === high ? usd(low) : `${usd(low)} – ${usd(high)}`);

/** "Tuesday, December 15, 2026" */
export function longDay(date) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}
const shortDate = (iso) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: business.timezone }).format(new Date(iso));
const quoteNumber = (row) => `TMI-${String(row.id || '').replace(/-/g, '').slice(0, 6).toUpperCase()}`;

// Fonts for clients that load them (Apple Mail, iOS, some Outlook); others use the fallbacks.
// White theme in every app, dark mode or not: "light only" for Apple Mail, iOS and
// Outlook; a same-colour background image on white areas, which Gmail's apps don't
// repaint; and Outlook.com's dark-mode attributes reset to the light colours.
const HEAD_TAGS = `<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Poppins:wght@600;700&display=swap" rel="stylesheet">
<style>
:root { color-scheme: light only; supported-color-schemes: light only; }
body, table, td, p, a { -webkit-text-size-adjust: 100%; }
[data-ogsc] .lt-ink, [data-ogsc] .lt-ink * { color: #17223b !important; }
[data-ogsb] .lt-white { background-color: #ffffff !important; }
[data-ogsb] .lt-page { background-color: ${PAGE} !important; }
@media (prefers-color-scheme: dark) {
  .lt-white { background: #ffffff !important; }
  .lt-page { background: ${PAGE} !important; }
  .lt-ink { color: #17223b !important; }
}
@media (max-width: 480px) {
  .px { padding-left: 22px !important; padding-right: 22px !important; }
  .h1 { font-size: 24px !important; line-height: 30px !important; }
  .stack, .stack td { display: block !important; width: 100% !important; }
}
</style>`;

// ---------- building blocks ----------

const label = (text, color = MUTED) =>
  `<span style="font:600 11px/16px ${HEAD};letter-spacing:0.12em;text-transform:uppercase;color:${color};">${escapeHtml(text)}</span>`;

/** The one main button. */
export const button = (text, href) =>
  `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:${RED};">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:15px 32px;border-radius:999px;font:600 15px/20px ${HEAD};color:#ffffff;text-decoration:none;">${escapeHtml(text)}</a>
</td></tr></table>`;

/** A quiet text link. */
export const textLink = (text, href) =>
  `<a href="${escapeHtml(href)}" style="font:600 14px/22px ${SANS};color:${BLUE};text-decoration:underline;text-underline-offset:3px;">${escapeHtml(text)}</a>`;

/** Label / value rows on hairlines, under a small caps title. */
export function facts(title, rows) {
  const items = rows.filter((r) => r && r.value);
  if (!items.length) return '';
  return `<tr><td class="px" style="padding:28px 40px 0;">
${label(title)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:10px;border-collapse:collapse;">
${items
  .map(
    (r) => `<tr>
<td width="136" valign="top" style="width:136px;padding:12px 12px 12px 0;border-top:1px solid ${HAIR};font:400 14px/21px ${SANS};color:${MUTED};">${escapeHtml(r.label)}</td>
<td valign="top" style="padding:12px 0;border-top:1px solid ${HAIR};font:500 15px/21px ${SANS};color:${INK};word-break:break-word;">${r.href ? `<a href="${escapeHtml(r.href)}" style="color:${BLUE};font-weight:600;text-decoration:underline;text-underline-offset:3px;">${escapeHtml(r.value)}</a>` : escapeHtml(r.value)}</td></tr>`,
  )
  .join('\n')}
</table></td></tr>`;
}

export const para = (text, { muted = false, top = 20 } = {}) =>
  `<tr><td class="px" style="padding:${top}px 40px 0;"><p style="margin:0;font:400 ${muted ? 14 : 15}px/24px ${SANS};color:${muted ? MUTED : INK};">${escapeHtml(text)}</p></td></tr>`;

/** Numbered next steps. */
function steps(title, list) {
  return `<tr><td class="px" style="padding:28px 40px 0;">
${label(title)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;">
${list
  .map(
    (text, i) => `<tr>
<td width="36" valign="top" style="width:36px;padding:0 0 14px;"><span style="display:inline-block;width:24px;height:24px;border-radius:12px;background:${NIGHT};font:600 12px/24px ${HEAD};color:#ffffff;text-align:center;">${i + 1}</span></td>
<td valign="top" style="padding:2px 0 14px;font:400 15px/22px ${SANS};color:${INK};">${escapeHtml(text)}</td></tr>`,
  )
  .join('\n')}
</table></td></tr>`;
}

/**
 * A receipt. kind: 'Quotation' | 'Estimate' | 'Your price'.
 * lines: [{ label, amount }] (amount already formatted); total: formatted.
 */
export function receipt({ kind, number, meta = [], lines = [], total, totalLabel = 'Total', note }) {
  const metaCells = meta.filter((m) => m && m.value);
  const metaRows = [];
  for (let i = 0; i < metaCells.length; i += 2) metaRows.push(metaCells.slice(i, i + 2));
  return `<tr><td class="px" style="padding:28px 40px 0;">
<table class="lt-white" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${HAIR};border-radius:14px;border-collapse:separate;overflow:hidden;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);">
<tr><td style="padding:18px 22px;background:${SOFT};border-bottom:1px solid ${HAIR};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td>${label(kind, BLUE)}</td>
${number ? `<td align="right" style="font:500 13px/18px ${SANS};color:${MUTED};">No. <span style="font-weight:600;color:${INK};">${escapeHtml(number)}</span></td>` : ''}
</tr></table></td></tr>
${
  metaRows.length
    ? `<tr><td style="padding:16px 22px 4px;"><table class="stack" role="presentation" width="100%" cellpadding="0" cellspacing="0">${metaRows
        .map(
          (pair) =>
            `<tr>${pair
              .map(
                (m) =>
                  `<td valign="top" width="50%" style="padding:0 12px 14px 0;">${label(m.label)}<br><span style="font:500 14px/21px ${SANS};color:${INK};">${escapeHtml(m.value)}</span></td>`,
              )
              .join('')}${pair.length === 1 ? '<td></td>' : ''}</tr>`,
        )
        .join('')}</table></td></tr>`
    : ''
}
<tr><td style="padding:${metaRows.length ? 0 : 10}px 22px 6px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${lines
  .map(
    (l) => `<tr>
<td style="padding:13px 0;border-bottom:1px dotted #c9d0e0;font:400 15px/22px ${SANS};color:${INK};">${escapeHtml(l.label)}</td>
<td align="right" style="padding:13px 0 13px 16px;border-bottom:1px dotted #c9d0e0;font:600 15px/22px ${SANS};color:${INK};white-space:nowrap;">${escapeHtml(l.amount)}</td></tr>`,
  )
  .join('\n')}
</table></td></tr>
<tr><td style="padding:14px 22px 22px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${NIGHT};border-radius:10px;border-collapse:separate;"><tr>
<td style="padding:16px 18px;font:600 13px/18px ${HEAD};letter-spacing:0.1em;text-transform:uppercase;color:#c9d5ff;">${escapeHtml(totalLabel)}</td>
<td align="right" style="padding:16px 18px;font:700 22px/26px ${HEAD};color:#ffffff;white-space:nowrap;">${escapeHtml(total)}</td>
</tr></table>
${note ? `<p style="margin:14px 0 0;font:400 14px/21px ${SANS};color:${MUTED};white-space:pre-line;">${escapeHtml(note)}</p>` : ''}
</td></tr>
</table></td></tr>`;
}

/** The page every customer email shares. */
export function emailShell({ preheader, eyebrow, heading, intro, body, action, links = [], fallbackLink, help = true, footnote, footerPlace = business.city }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${HEAD_TAGS}
<title>${escapeHtml(heading)}</title>
</head>
<body class="lt-page" style="margin:0;padding:0;background:${PAGE};background-image:linear-gradient(${PAGE},${PAGE});">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || intro)}</div>
<table class="lt-page" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAGE};background-image:linear-gradient(${PAGE},${PAGE});">
<tr><td align="center" style="padding:32px 12px;">
<table class="lt-white lt-ink" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border-radius:20px;border-collapse:separate;overflow:hidden;box-shadow:0 18px 40px -24px rgba(1,11,61,0.35);">
<tr><td class="px" style="padding:28px 40px 34px;background:${NIGHT};background-image:linear-gradient(135deg,${NIGHT} 0%,${BLUE} 100%);">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td><a class="lt-white" href="${SITE_ORIGIN}" style="display:inline-block;padding:9px 12px;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border-radius:10px;text-decoration:none;"><img src="${SITE_ORIGIN}${business.logo}" width="150" alt="${escapeHtml(business.name)}" style="display:block;width:150px;height:auto;border:0;font:700 16px/20px ${HEAD};color:${BLUE};"></a></td>
<td align="right" valign="middle"><span style="display:inline-block;padding:6px 12px;border:1px solid rgba(255,255,255,0.35);border-radius:999px;font:600 11px/14px ${HEAD};letter-spacing:0.12em;text-transform:uppercase;color:#ffffff;">${escapeHtml(eyebrow)}</span></td>
</tr></table>
<h1 class="h1" style="margin:28px 0 0;font:700 28px/36px ${HEAD};color:#ffffff;">${escapeHtml(heading)}</h1>
<p style="margin:10px 0 0;font:400 16px/25px ${SANS};color:#d7def5;">${escapeHtml(intro)}</p>
<div style="margin-top:22px;width:44px;height:3px;background:${RED};border-radius:2px;"></div>
</td></tr>
${body}
${action ? `<tr><td class="px" style="padding:32px 40px 0;">${action}</td></tr>` : ''}
${links.length ? `<tr><td class="px" style="padding:16px 40px 0;">${links.join(`<span style="color:${LINE};"> &nbsp;|&nbsp; </span>`)}</td></tr>` : ''}
${fallbackLink ? `<tr><td class="px" style="padding:16px 40px 0;"><p style="margin:0;font:400 13px/20px ${SANS};color:${MUTED};">Button not working? Copy this link into your browser:<br><a href="${escapeHtml(fallbackLink)}" style="color:${BLUE};word-break:break-all;">${escapeHtml(fallbackLink)}</a></p></td></tr>` : ''}
${help ? `<tr><td class="px" style="padding:32px 40px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:18px 20px;background:${SOFT};border-radius:12px;font:400 14px/22px ${SANS};color:${MUTED};">Questions? Call us at <a href="${business.phoneHref}" style="font-weight:600;color:${BLUE};text-decoration:none;">${escapeHtml(business.phone)}</a>. All times are New Orleans time.</td></tr></table></td></tr>` : ''}
${footnote ? `<tr><td class="px" style="padding:14px 40px 0;"><p style="margin:0;font:400 13px/20px ${SANS};color:${MUTED};">${escapeHtml(footnote)}</p></td></tr>` : ''}
<tr><td style="padding:36px 0 0;"></td></tr>
<tr><td class="px" style="padding:24px 40px;background:${NIGHT};">
<p style="margin:0;font:600 14px/20px ${HEAD};color:#ffffff;">${escapeHtml(business.fullName)}</p>
<p style="margin:4px 0 0;font:400 13px/20px ${SANS};color:#aebbe6;">${escapeHtml(footerPlace)}<br><a href="${SITE_ORIGIN}" style="color:#ffffff;text-decoration:none;">totalmobileinstall.com</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

const textEmail = (lines) => [...lines.filter(Boolean), `Questions? Call ${business.phone}.`, business.fullName].join('\n');

/** The price receipt for a quote the customer booked from (shown on appointment emails). */
function bookedPrice(row) {
  if (!row.quote_accepted_at || !row.quote?.items?.length) return '';
  return receipt({
    kind: 'Your price',
    number: quoteNumber(row),
    lines: row.quote.items.map((it) => ({ label: it.label, amount: usd(it.cents) })),
    total: usd(row.quote.total_cents),
  });
}

// ---------- the emails ----------

/** Right after the form: the customer's copy, what happens next, and two shortcuts. */
// Free-text messages stay out so the form can't relay custom messages to other people's inboxes.
export function buildCustomerCopyEmail({ values, service, actionLinks, schedule, estimate = null }) {
  const firstName = String(values.fullName || '').trim().split(/\s+/)[0] || 'there';
  const type = values.requestType;
  const when = values.preferredDate ? formatPreferred(values, schedule) : '';
  const next = {
    appointment: ['Our team checks your requested time and confirms it with you.', 'You receive a confirmation email with the day and time.', 'We remind you the day before, then come to you.'],
    quotation: ['Our team prices the job for your vehicle.', 'You receive your quote by email, with a button to book.', 'Book when you’re ready; we confirm and come to you.'],
    urgent: ['Our team sees your request right away and calls you as soon as possible.', 'We agree a time and come to you.'],
  }[type] || ['Our team reviews your request and contacts you.'];
  const confirmation = 'This is a request, not a confirmed appointment. Our team will contact you to confirm.';
  const urgentHelp = `Need it sooner? Choose Urgent below and we'll alert the team. If nobody replies within 30 minutes to 1 hour, please call ${business.phone}.`;
  const rows = [
    { label: 'Request', value: requestTypes[type] },
    { label: 'Service', value: service.name },
    { label: 'Vehicle', value: values.vehicle },
    { label: 'VIN', value: values.vinNumber },
    { label: 'Plate No.', value: values.plateNumber },
    { label: 'Location', value: values.location },
    { label: 'Requested time', value: when },
    { label: 'Your phone', value: values.phone },
  ];
  const estimateLines = estimate ? estimate.lines.map((l) => ({ label: l.label, amount: range(l.low, l.high) })) : [];
  if (estimate?.tax?.rate) estimateLines.push({ label: `Tax (${estimate.tax.rate}%)`, amount: range(estimate.tax.low, estimate.tax.high) });
  const text = textEmail([
    `Hi ${firstName},`,
    'We received your service request. Here is your copy:',
    ...rows.filter((r) => r.value).map((r) => `${r.label}: ${r.value}`),
    estimate && `Estimate shown: ${range(estimate.total.low, estimate.total.high)} (our team confirms the exact price).`,
    confirmation,
    'What happens next:',
    ...next.map((s, i) => `${i + 1}. ${s}`),
    type !== 'urgent' && urgentHelp,
    type !== 'urgent' && `Urgent: ${actionLinks.urgent}`,
    type !== 'quotation' && `Prefer a quote first? Quotation or Inquiry: ${actionLinks.quotation}`,
    'If you did not make this request, you can ignore this email.',
  ]);
  const html = emailShell({
    eyebrow: 'Request received',
    heading: 'We’ve got your request',
    intro: `Hi ${firstName}, thank you for choosing ${business.name}. Here is a copy for your records.`,
    body: [
      facts('Your request', rows),
      estimate
        ? receipt({ kind: 'Estimate', lines: estimateLines, total: range(estimate.total.low, estimate.total.high), totalLabel: 'Estimated total', note: 'An estimate from the details you gave. Our team confirms the exact price before any work.' })
        : '',
      para(confirmation, { muted: true }),
      steps('What happens next', next),
      type !== 'urgent' ? para(urgentHelp, { muted: true, top: 4 }) : '',
    ].join('\n'),
    action: button(`Call ${business.phone}`, business.phoneHref),
    links: [type !== 'urgent' && textLink('Urgent', actionLinks.urgent), type !== 'quotation' && textLink('Quotation or Inquiry', actionLinks.quotation)].filter(Boolean),
    help: false,
    footnote: 'If you did not make this request, you can ignore this email.',
  });
  return { subject: `We received your request - ${business.name}`, text, html };
}

const APPOINTMENT = {
  confirmed: { eyebrow: 'Confirmed', subject: 'Your appointment is confirmed', heading: 'Your appointment is confirmed', intro: 'Good news: our team has confirmed your appointment.', note: 'Our technician comes to the address above. Please have the vehicle somewhere we can reach it, with a little space around it.' },
  changed: { eyebrow: 'New time', subject: 'Your appointment time has changed', heading: 'Your appointment has a new time', intro: 'Your appointment has moved to a new time, as arranged with our team.', note: 'The earlier time no longer applies. If this time doesn’t work for you, call us and we’ll find another.' },
  cancelled: { eyebrow: 'Cancelled', subject: 'Your appointment has been cancelled', heading: 'Your appointment is cancelled', intro: 'The appointment below has been cancelled. If you didn’t expect this, or would like a new time, please call us.', note: '' },
  reminder: { eyebrow: 'Tomorrow', subject: 'Reminder: your appointment is tomorrow', heading: 'See you tomorrow', intro: 'A quick reminder about your appointment tomorrow.', note: 'Need to change the time? Please call us as early as you can.' },
};

/** Confirmed, changed, cancelled or the day-before reminder. */
export function buildAppointmentEmail({ kind, row, schedule, technicians = [] }) {
  const copy = APPOINTMENT[kind];
  if (!copy) throw new Error(`Unknown appointment email: ${kind}`);
  const firstName = firstNameOf(row);
  const when = `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}`;
  const tech = technicians.length && kind !== 'cancelled' ? { label: technicians.length > 1 ? 'Your technicians' : 'Your technician', value: technicians.join(', ') } : null;
  const rows = [
    { label: kind === 'cancelled' ? 'Was booked for' : 'When', value: when },
    { label: 'Service', value: serviceName(row.service_id) },
    { label: 'Vehicle', value: row.vehicle },
    { label: 'Address', value: row.location },
    tech,
  ];
  const book = `${SITE_ORIGIN}/book-service#type=appointment`;
  const price = kind === 'cancelled' ? '' : bookedPrice(row);
  const text = textEmail([
    `Hi ${firstName},`,
    copy.intro,
    ...rows.filter(Boolean).map((r) => `${r.label}: ${r.value}`),
    price && `Your price: ${usd(row.quote.total_cents)} (quote ${quoteNumber(row)})`,
    copy.note,
    kind === 'cancelled' && `Book again: ${book}`,
  ]);
  const html = emailShell({
    eyebrow: copy.eyebrow,
    heading: copy.heading,
    intro: `Hi ${firstName}, ${copy.intro.charAt(0).toLowerCase()}${copy.intro.slice(1)}`,
    body: [facts('Appointment', rows), copy.note ? para(copy.note) : '', price].join('\n'),
    action: kind === 'cancelled' ? button('Book a new time', book) : button(`Call ${business.phone}`, business.phoneHref),
    help: kind === 'cancelled',
  });
  return { subject: `${copy.subject} - ${business.name}`, text, html };
}

/** The quotation as a receipt, with the booking button. */
export function buildQuoteEmail({ row, quote, link }) {
  const firstName = firstNameOf(row);
  const service = serviceName(row.service_id);
  const total = usd(quote.total_cents);
  const sentAt = quote.sent_at || new Date().toISOString();
  const validUntil = shortDate(new Date(Date.parse(sentAt) + 30 * 86_400_000).toISOString());
  const text = textEmail([
    `Hi ${firstName},`,
    `Here is your quote ${quoteNumber(row)} for ${service} (${row.vehicle}).`,
    ...quote.items.map((item) => `${item.label}: ${usd(item.cents)}`),
    `Total: ${total}`,
    quote.note && `Note: ${quote.note}`,
    `Valid until ${validUntil}.`,
    `Happy with the quote? Book your appointment here: ${link}`,
  ]);
  const html = emailShell({
    preheader: `Your quote: ${total}. Book your appointment online.`,
    eyebrow: 'Quotation',
    heading: `Your quote is ready: ${total}`,
    intro: `Hi ${firstName}, here is the price for your ${service.toLowerCase()}. If you’re happy with it, book a time below.`,
    body: receipt({
      kind: 'Quotation',
      number: quoteNumber(row),
      meta: [
        { label: 'Date', value: shortDate(sentAt) },
        { label: 'Valid until', value: validUntil },
        { label: 'Prepared for', value: row.full_name },
        { label: 'Vehicle', value: row.vehicle },
        { label: 'Service', value: service },
      ],
      lines: quote.items.map((it) => ({ label: it.label, amount: usd(it.cents) })),
      total,
      note: quote.note,
    }),
    action: button('Book your appointment', link),
    fallbackLink: link,
    footnote: 'Our team confirms your time after you book. The booking link works for 30 days.',
  });
  return { subject: `Your quote from ${business.name}: ${total}`, text, html };
}

/** One friendly reminder for a quote that hasn't been booked. */
export function buildQuoteFollowUpEmail({ row, link }) {
  const firstName = firstNameOf(row);
  const service = serviceName(row.service_id);
  const total = usd(row.quote?.total_cents || 0);
  const text = textEmail([
    `Hi ${firstName},`,
    `Just checking in on your ${service.toLowerCase()} quote (${total}) for your ${row.vehicle}.`,
    `If you're happy with it, you can pick a day and time here: ${link}`,
  ]);
  const html = emailShell({
    eyebrow: 'Your quote',
    heading: 'Still interested?',
    intro: `Hi ${firstName}, just checking in on your ${service.toLowerCase()} quote. Your price is still available.`,
    body: receipt({
      kind: 'Quotation',
      number: quoteNumber(row),
      meta: [
        { label: 'Service', value: service },
        { label: 'Vehicle', value: row.vehicle },
      ],
      lines: (row.quote?.items || []).map((it) => ({ label: it.label, amount: usd(it.cents) })),
      total,
    }),
    action: button('Book your appointment', link),
    fallbackLink: link,
    footnote: 'Decided not to go ahead? No need to reply.',
  });
  return { subject: `Your quote from ${business.name}: ${total}`, text, html };
}

/** After a booked job is marked Done: thanks, and links to review us. */
export function buildReviewEmail({ row, technicians = [] }) {
  const firstName = firstNameOf(row);
  const service = serviceName(row.service_id);
  const who = technicians.length ? technicians.join(' and ') : 'our team';
  const text = textEmail([
    `Hi ${firstName},`,
    `Thank you for choosing ${business.name} for your ${service.toLowerCase()}. We hope ${who} took good care of you.`,
    'If you have a minute, a quick review helps other New Orleans drivers find a team they can trust:',
    `Google: ${business.googleReviewUrl}`,
    `Facebook: ${business.facebookReviewUrl}`,
    "Anything not right? Call us and we'll make it right.",
  ]);
  const html = emailShell({
    eyebrow: 'Thank you',
    heading: 'Thank you for choosing us',
    intro: `Hi ${firstName}, we hope ${who} took good care of you and your ${service.toLowerCase()} went smoothly.`,
    body: para('If you have a minute, a short review on Google or Facebook helps other New Orleans drivers find a team they can trust. It only takes a few taps.', { top: 28 }),
    action: button('Review us on Google', business.googleReviewUrl),
    links: [textLink('Review us on Facebook', business.facebookReviewUrl)],
    footnote: 'Anything not right with the work? Call us and we’ll make it right.',
  });
  return { subject: `Thank you from ${business.name}`, text, html };
}

/**
 * Why we had to move an appointment. The key is stored; the text goes to the
 * customer, so it stays honest but short (no internal detail).
 */
export const UNAVAILABLE_REASONS = Object.freeze({
  emergency: 'An urgent job came up that our technician has to attend to.',
  technician: 'Your technician is unavailable at that time.',
  weather: 'The weather won’t allow safe glass work at that time.',
  parts: 'The glass for your vehicle hasn’t arrived in time.',
  other: '',
});

/** We can't keep a time after all: say sorry, free it, and let them pick a new one. */
export function buildRebookEmail({ row, schedule, reason, link }) {
  const firstName = firstNameOf(row);
  const service = serviceName(row.service_id);
  const was = `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}`;
  const sorry = 'We’re sorry for the change. Pick any open time that suits you, and our team will confirm it with you. Your price stays the same.';
  const text = textEmail([
    `Hi ${firstName},`,
    `We’re very sorry, but we can no longer keep your appointment on ${was}.`,
    reason && `Why: ${reason}`,
    sorry,
    `Choose a new time here: ${link}`,
    'Prefer to talk? Call us and we’ll find a time together.',
  ]);
  const html = emailShell({
    preheader: 'We need to move your appointment. Pick a new time that suits you.',
    eyebrow: 'New time needed',
    heading: 'We need to move your appointment',
    intro: `Hi ${firstName}, we’re very sorry, but we can no longer keep the time below.`,
    body: [
      facts('Your appointment', [
        { label: 'Was booked for', value: was },
        { label: 'Service', value: service },
        { label: 'Vehicle', value: row.vehicle },
        { label: 'Why', value: reason },
      ]),
      para(sorry),
    ].join('\n'),
    action: button('Choose a new time', link),
    fallbackLink: link,
    footnote: 'Prefer to talk? Call us and we’ll find a time together. The link works for 30 days.',
  });
  return { subject: `We need to move your appointment - ${business.name}`, text, html };
}

/** The customer picked a time (from a quote, or after we had to move one): it's held, not yet confirmed. */
export function buildTimeHeldEmail({ row, schedule, rebook = false }) {
  const firstName = firstNameOf(row);
  const when = `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}`;
  const rows = [
    { label: 'Requested time', value: when },
    { label: 'Service', value: serviceName(row.service_id) },
    { label: 'Vehicle', value: row.vehicle },
    { label: 'Address', value: row.location },
  ];
  const price = row.quote?.items?.length
    ? receipt({ kind: 'Your price', number: quoteNumber(row), lines: row.quote.items.map((it) => ({ label: it.label, amount: usd(it.cents) })), total: usd(row.quote.total_cents) })
    : '';
  const next = ['Our team checks the time and confirms it with you.', 'You receive a confirmation email with your technician’s name.', 'We remind you the day before, then come to you.'];
  const text = textEmail([
    `Hi ${firstName},`,
    rebook ? 'Thank you for picking a new time. We’re holding it for you.' : 'Thank you for booking from your quote. We’re holding your time.',
    ...rows.map((r) => `${r.label}: ${r.value}`),
    row.quote?.items?.length && `Your price: ${usd(row.quote.total_cents)} (quote ${quoteNumber(row)})`,
    'This time is held, not yet confirmed. You’ll get a confirmation email once our team confirms it.',
  ]);
  const html = emailShell({
    preheader: `We’re holding ${when} for you. Confirmation to follow.`,
    eyebrow: 'Time held',
    heading: 'We’re holding your time',
    intro: `Hi ${firstName}, ${rebook ? 'thank you for picking a new time' : 'thank you for booking from your quote'}. Here are the details.`,
    body: [
      facts('Your appointment', rows),
      price,
      para('This time is held, not yet confirmed. You’ll get a confirmation email once our team confirms it.', { muted: true }),
      steps('What happens next', next),
    ].join('\n'),
    action: button(`Call ${business.phone}`, business.phoneHref),
    help: false,
    footnote: 'Need a different time? Call us and we’ll sort it out.',
  });
  return { subject: `We’re holding your time - ${business.name}`, text, html };
}
