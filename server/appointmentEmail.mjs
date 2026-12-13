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
  LINE,
  MUTED,
  NIGHT,
  SITE_ORIGIN,
  SOFT,
  actionButton,
  escapeHtml,
  section,
} from './requestEmail.mjs';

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
export function buildAppointmentEmail({ kind, row, schedule }) {
  const copy = COPY[kind];
  if (!copy) throw new Error(`Unknown appointment email: ${kind}`);
  const firstName = String(row.full_name || '').trim().split(/\s+/)[0] || 'there';
  const when = `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}`;
  const details = [
    { label: kind === 'cancelled' ? 'Was booked for' : 'When', value: when },
    { label: 'Service', value: findService(row.service_id)?.name || row.service_id },
    { label: 'Vehicle', value: row.vehicle },
    { label: 'Address', value: row.location },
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
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${EMAIL_HEAD}
<title>${escapeHtml(copy.subject)}</title>
</head>
<body class="tmi-page" style="margin:0;padding:0;background:${SOFT};">
<table class="tmi-page" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${SOFT};">
<tr><td align="center" style="padding:24px 12px;">
<table class="tmi-card" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#ffffff;border:1px solid ${LINE};border-radius:4px;border-collapse:separate;overflow:hidden;">
<tr><td class="tmi-logo-row" style="padding:12px 20px;background:#ffffff;">
<a href="${SITE_ORIGIN}" style="display:inline-block;padding:10px 12px;background:#ffffff;background-image:linear-gradient(#ffffff,#ffffff);border-radius:4px;text-decoration:none;"><img src="${SITE_ORIGIN}${business.logo}" width="230" alt="${escapeHtml(business.name)}" style="display:block;width:230px;max-width:100%;height:auto;border:0;font:700 18px/24px ${FONT};color:${BLUE};"></a>
</td></tr>
<tr><td style="padding:30px 32px;background:${NIGHT};">
<h1 style="margin:0;font:600 28px/34px ${FONT};color:#ffffff;">${escapeHtml(copy.heading)}</h1>
<p style="margin:10px 0 0;font:500 16px/24px ${FONT};color:#ffffff;">Hi ${escapeHtml(firstName)}, ${escapeHtml(copy.intro.charAt(0).toLowerCase() + copy.intro.slice(1))}</p>
</td></tr>
${section('Appointment', details)}
<tr><td style="padding:24px 32px 0;">
<p class="tmi-note" style="margin:0;padding:14px 18px;background:#e9edf8;border-radius:3px;font:600 14px/21px ${FONT};color:${BLUE};">${escapeHtml(copy.note)}</p>
</td></tr>
<tr><td style="padding:24px 32px 24px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
${actionButton(`Call ${business.phone}`, business.phoneHref, BLUE)}
${kind === 'cancelled' ? actionButton('Book a new time', book, '#d30103') : ''}
</tr></table>
<p class="tmi-muted" style="margin:8px 0 0;font:400 13px/20px ${FONT};color:${MUTED};">Times are New Orleans time. Our arrival window is the time shown above.</p>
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
  return { subject: `${copy.subject} - ${business.name}`, text, html };
}
