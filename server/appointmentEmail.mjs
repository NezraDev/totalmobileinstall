// Customer emails about a booked appointment: confirmed, time changed,
// cancelled, and the reminder the day before. Same look as the request copy
// in requestEmail.mjs. Sent from the admin page (server/admin.mjs) and the
// daily reminder job (server/reminders.mjs).
import { business } from '../src/content/business.js';
import { findService } from '../src/content/services.js';
import { windowText } from '../src/content/schedule.js';
import {
  BLUE,
  EMAIL_HEAD,
  FONT,
  INK,
  LINE,
  MUTED,
  NIGHT,
  SITE_ORIGIN,
  SOFT,
  actionButton,
  escapeHtml,
  section,
} from './requestEmail.mjs';

/** The branded layout shared by the customer emails in this file. */
export function emailShell({ title, heading, intro, body, note, buttons, afterButtons = '', footnote }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${EMAIL_HEAD}
<title>${escapeHtml(title)}</title>
</head>
<body class="tmi-page" style="margin:0;padding:0;background:${SOFT};">
<table class="tmi-page" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SOFT};">
<tr><td align="center" style="padding:24px 12px;">
<table class="tmi-card" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border:1px solid ${LINE};border-radius:4px;border-collapse:separate;overflow:hidden;">
<tr><td class="tmi-logo-row" style="padding:12px 20px;background:#ffffff;">
<a href="${SITE_ORIGIN}" style="display:inline-block;padding:10px 12px;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border-radius:4px;text-decoration:none;"><img src="${SITE_ORIGIN}${business.logo}" width="230" alt="${escapeHtml(business.name)}" style="display:block;width:230px;max-width:100%;height:auto;border:0;font:700 18px/24px ${FONT};color:${BLUE};"></a>
</td></tr>
<tr><td style="padding:30px 32px;background:${NIGHT};">
<h1 style="margin:0;font:600 28px/34px ${FONT};color:#ffffff;">${escapeHtml(heading)}</h1>
<p style="margin:10px 0 0;font:500 16px/24px ${FONT};color:#ffffff;">${escapeHtml(intro)}</p>
</td></tr>
${body}
${note ? `<tr><td style="padding:24px 32px 0;">
<p class="tmi-note" style="margin:0;padding:14px 18px;background:#e9edf8;border-radius:3px;font:600 14px/21px ${FONT};color:${BLUE};white-space:pre-line;">${escapeHtml(note)}</p>
</td></tr>` : ''}
<tr><td style="padding:24px 32px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
${buttons}
</tr></table>
${afterButtons}
${footnote ? `<p class="tmi-muted" style="margin:8px 0 0;font:400 13px/20px ${FONT};color:${MUTED};">${escapeHtml(footnote)}</p>` : ''}
</td></tr>
<tr><td style="padding:20px 32px;background:${NIGHT};font:400 13px/20px ${FONT};color:#c9d5ff;">
${escapeHtml(business.fullName)}<br>
${escapeHtml(business.city)}<br>
<a href="${SITE_ORIGIN}" style="color:#ffffff;text-decoration:none;">totalmobileinstall.com</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** "Tuesday, December 15, 2026" */
export function longDay(date) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

const COPY = {
  confirmed: {
    subject: 'Your appointment is confirmed',
    heading: 'Your appointment is confirmed',
    intro: 'Good news: our team has confirmed your appointment. Here are the details.',
    note: 'Our technician comes to the address above. Please have the vehicle somewhere we can reach it, with a little space around it.',
  },
  changed: {
    subject: 'Your appointment time has changed',
    heading: 'New appointment time',
    intro: 'Your appointment has moved to a new time, as arranged with our team. Here are the updated details.',
    note: 'The earlier time no longer applies. If this new time doesn’t work for you, call us and we’ll find another.',
  },
  cancelled: {
    subject: 'Your appointment has been cancelled',
    heading: 'Your appointment is cancelled',
    intro: 'Your appointment below has been cancelled. If you didn’t expect this, or would like a new time, please call us.',
    note: 'You can book again any time on our website.',
  },
  reminder: {
    subject: 'Reminder: your appointment is tomorrow',
    heading: 'See you tomorrow',
    intro: 'A quick reminder about your appointment tomorrow.',
    note: 'If you need to change the time, please call us as early as you can.',
  },
};

/**
 * kind: confirmed | changed | cancelled | reminder
 * row: a requests row (full_name, preferred_date, preferred_window, service_id, vehicle, location)
 */
export function buildAppointmentEmail({ kind, row, schedule, technicians = [] }) {
  const copy = COPY[kind];
  if (!copy) throw new Error(`Unknown appointment email: ${kind}`);
  const firstName = String(row.full_name || '').trim().split(/\s+/)[0] || 'there';
  const when = `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}`;
  const details = [
    { label: kind === 'cancelled' ? 'Was booked for' : 'When', value: when },
    { label: 'Service', value: findService(row.service_id)?.name || row.service_id },
    { label: 'Vehicle', value: row.vehicle },
    { label: 'Address', value: row.location },
    ...(technicians.length && kind !== 'cancelled'
      ? [{ label: technicians.length > 1 ? 'Your technicians' : 'Your technician', value: technicians.join(', ') }]
      : []),
  ];
  const book = `${SITE_ORIGIN}/book-service`;
  const text = [
    `Hi ${firstName},`,
    copy.intro,
    ...details.map(({ label, value }) => `${label}: ${value}`),
    copy.note,
    `Questions? Call ${business.phone}.`,
    ...(kind === 'cancelled' ? [`Book again: ${book}`] : []),
    business.fullName,
  ].join('\n');
  const html = emailShell({
    title: copy.subject,
    heading: copy.heading,
    intro: `Hi ${firstName}, ${copy.intro.charAt(0).toLowerCase() + copy.intro.slice(1)}`,
    body: section('Appointment', details),
    note: copy.note,
    buttons: [
      actionButton(`Call ${business.phone}`, business.phoneHref, BLUE),
      kind === 'cancelled' ? actionButton('Book a new time', book, '#d30103') : '',
    ].join(''),
    footnote: 'Times are New Orleans time. Our arrival window is the time shown above.',
  });
  return { subject: `${copy.subject} - ${business.name}`, text, html };
}

const usd = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

/** The quotation breakdown with a "Book your appointment" link (server/quote.mjs). */
export function buildQuoteEmail({ row, quote, link }) {
  const firstName = String(row.full_name || '').trim().split(/\s+/)[0] || 'there';
  const service = findService(row.service_id)?.name || row.service_id;
  const lines = quote.items.map((item) => ({ label: item.label, value: usd(item.cents) }));
  const total = usd(quote.total_cents);
  const cell = `font:500 15px/22px ${FONT};color:${INK};padding:12px 0;border-bottom:1px solid ${LINE};`;
  const table = `<tr><td style="padding:28px 32px 0;">
<h2 class="tmi-heading" style="margin:0 0 6px;font:600 18px/24px ${FONT};color:${BLUE};">Your quote</h2>
<p class="tmi-muted" style="margin:0 0 10px;font:400 14px/21px ${FONT};color:${MUTED};">${escapeHtml(service)} · ${escapeHtml(row.vehicle)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${lines.map((l) => `<tr><td class="tmi-ink tmi-line" style="${cell}">${escapeHtml(l.label)}</td><td class="tmi-ink tmi-line" align="right" style="${cell}white-space:nowrap;padding-left:16px;">${escapeHtml(l.value)}</td></tr>`).join('\n')}
<tr><td class="tmi-ink" style="font:700 17px/24px ${FONT};color:${INK};padding:14px 0 0;">Total</td><td class="tmi-ink" align="right" style="font:700 17px/24px ${FONT};color:${INK};padding:14px 0 0 16px;white-space:nowrap;">${escapeHtml(total)}</td></tr>
</table>
</td></tr>`;
  const text = [
    `Hi ${firstName},`,
    `Here is your quote for ${service} (${row.vehicle}).`,
    ...lines.map((l) => `${l.label}: ${l.value}`),
    `Total: ${total}`,
    quote.note && `Note: ${quote.note}`,
    `Happy with the quote? Book your appointment here: ${link}`,
    `The link works for 30 days. Questions? Call ${business.phone}.`,
    business.fullName,
  ]
    .filter(Boolean)
    .join('\n');
  const html = emailShell({
    title: 'Your quote',
    heading: 'Your quote is ready',
    intro: `Hi ${firstName}, here is the breakdown for your ${service.toLowerCase()}.`,
    body: table,
    note: quote.note,
    buttons: [actionButton('Book your appointment', link, '#d30103'), actionButton(`Call ${business.phone}`, business.phoneHref, BLUE)].join(''),
    footnote: 'If you’re happy with the quote, use the button to pick a day and time. Our team then confirms it with you. The link works for 30 days.',
    // The plain address too, for email apps that hide styled buttons.
    afterButtons: `<p class="tmi-ink" style="margin:14px 0 0;font:400 14px/21px ${FONT};color:${INK};">Button not working? Copy this link into your browser:<br><a class="tmi-link" href="${escapeHtml(link)}" style="color:${BLUE};font-weight:600;word-break:break-all;">${escapeHtml(link)}</a></p>`,
  });
  return { subject: `Your quote from ${business.name}: ${total}`, text, html };
}

/** After a booked job is marked Done: thanks, and a link to review us on Google. */
export function buildReviewEmail({ row, technicians = [] }) {
  const firstName = String(row.full_name || '').trim().split(/\s+/)[0] || 'there';
  const service = findService(row.service_id)?.name || row.service_id;
  const who = technicians.length ? technicians.join(' and ') : 'our team';
  const text = [
    `Hi ${firstName},`,
    `Thank you for choosing ${business.name} for your ${service.toLowerCase()}. We hope ${who} took good care of you.`,
    'If you have a minute, a quick review helps other New Orleans drivers find a team they can trust:',
    `Google: ${business.googleReviewUrl}`,
    `Facebook: ${business.facebookReviewUrl}`,
    `Anything not right? Call us at ${business.phone} and we'll make it right.`,
    business.fullName,
  ].join('\n');
  const html = emailShell({
    title: 'Thank you',
    heading: 'Thank you for choosing us',
    intro: `Hi ${firstName}, thank you for choosing ${business.name}. We hope ${who} took good care of you.`,
    body: `<tr><td style="padding:28px 32px 0;">
<p class="tmi-ink" style="margin:0;font:400 16px/25px ${FONT};color:${INK};">If you have a minute, a quick review on Google or Facebook helps other New Orleans drivers find a team they can trust. It only takes a few taps.</p>
</td></tr>`,
    note: '',
    buttons: [actionButton('Review us on Google', business.googleReviewUrl, '#d30103'), actionButton('Review us on Facebook', business.facebookReviewUrl, BLUE)].join(''),
    footnote: `Anything not right with the work? Call us at ${business.phone} and we’ll make it right.`,
  });
  return { subject: `Thank you from ${business.name}`, text, html };
}

/** A friendly nudge a few days after a quote that hasn't been booked yet. */
export function buildQuoteFollowUpEmail({ row, link }) {
  const firstName = String(row.full_name || '').trim().split(/\s+/)[0] || 'there';
  const service = findService(row.service_id)?.name || row.service_id;
  const total = usd(row.quote?.total_cents || 0);
  const text = [
    `Hi ${firstName},`,
    `Just checking in on your ${service.toLowerCase()} quote (${total}) for your ${row.vehicle}.`,
    `If you're happy with it, you can pick a day and time here: ${link}`,
    `Questions about the quote? Call us at ${business.phone}.`,
    business.fullName,
  ].join('\n');
  const html = emailShell({
    title: 'Your quote',
    heading: 'Still interested?',
    intro: `Hi ${firstName}, just checking in on your ${service.toLowerCase()} quote.`,
    body: section('Your quote', [
      { label: 'Service', value: service },
      { label: 'Vehicle', value: row.vehicle },
      { label: 'Total', value: total },
    ]),
    note: '',
    buttons: [actionButton('Book your appointment', link, '#d30103'), actionButton(`Call ${business.phone}`, business.phoneHref, BLUE)].join(''),
    afterButtons: `<p class="tmi-ink" style="margin:14px 0 0;font:400 14px/21px ${FONT};color:${INK};">Button not working? Copy this link into your browser:<br><a class="tmi-link" href="${escapeHtml(link)}" style="color:${BLUE};font-weight:600;word-break:break-all;">${escapeHtml(link)}</a></p>`,
    footnote: 'Questions about the price? Call us and we’ll talk it through. If you’ve decided not to go ahead, no need to reply.',
  });
  return { subject: `Your quote from ${business.name}: ${total}`, text, html };
}
