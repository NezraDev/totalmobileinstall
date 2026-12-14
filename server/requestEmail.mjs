import { business } from '../src/content/business.js';
import { heardText, requestTypes } from '../src/integrations/contactValidation.js';
import { damageText } from '../src/content/damage.js';
import { rangeText } from '../src/content/pricing.js';
import { windowText } from '../src/content/schedule.js';

export const TEAM_REPLY_TO = 'quotes@totalmobileglass.com';
export const SITE_ORIGIN = 'https://totalmobileinstall.com';
export const FONT = "Manrope, 'Segoe UI', Helvetica, Arial, sans-serif";
export const NIGHT = '#010b3d';
export const BLUE = '#011a82';
export const RED = '#d30103';
export const INK = '#17223b';
export const MUTED = '#505b6e';
export const LINE = '#dfe3ec';
export const SOFT = '#f4f6fb';

// Every email stays in the white Total Mobile Install theme, even in dark mode
// (see LIGHT_ONLY in appointmentEmail.mjs, which the layout uses).
export const EMAIL_HEAD = `<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<style>:root { color-scheme: light only; supported-color-schemes: light only; }</style>`;

export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ],
  );

function formatDate(value) {
  if (!value) return 'Not specified';
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
}

/** "Tuesday, December 15, 2026, Morning (7–10 AM)" when a window was chosen. */
export function formatPreferred(values, schedule) {
  const date = formatDate(values.preferredDate);
  const window = values.preferredDate && windowText(values.preferredWindow, schedule);
  return window ? `${date}, ${window}` : date;
}

function formatReceived(time) {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: business.timezone,
  }).format(new Date(time));
}

const detailRow = ({ label, value, href }, isLast) => {
  const content = href
    ? `<a href="${escapeHtml(href)}" class="tmi-link" style="color:${BLUE};font-weight:600;text-decoration:underline;">${escapeHtml(value)}</a>`
    : escapeHtml(value);
  return `<tr>
<td class="tmi-muted tmi-line" width="122" valign="top" style="width:122px;padding:13px 16px 13px 0;${isLast ? '' : `border-bottom:1px solid ${LINE};`}font:500 14px/20px ${FONT};color:${MUTED};">${escapeHtml(label)}</td>
<td class="tmi-ink tmi-line" valign="top" style="padding:13px 0;${isLast ? '' : `border-bottom:1px solid ${LINE};`}font:600 15px/22px ${FONT};color:${INK};word-break:break-word;">${content}</td>
</tr>`;
};

export const actionButton = (label, href, background) =>
  `<td style="padding:0 10px 10px 0;"><a class="${background === BLUE ? 'tmi-button-blue' : ''}" href="${escapeHtml(href)}" style="display:inline-block;padding:13px 22px;background:${background};border-radius:3px;font:700 14px/20px ${FONT};color:#ffffff;text-decoration:none;">${escapeHtml(label)}</a></td>`;

export const section = (title, rows) => `<tr><td style="padding:28px 32px 0;">
<h2 class="tmi-heading" style="margin:0 0 6px;font:600 18px/24px ${FONT};color:${BLUE};">${title}</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
${rows.map((row, index) => detailRow(row, index === rows.length - 1)).join('\n')}
</table>
</td></tr>`;

export function buildRequestEmail({ values, service, receivedAt, schedule, photoCount = 0, estimate = null, adminUrl = '' }) {
  const preferredDate = formatPreferred(values, schedule);
  const heard = heardText(values.heardFrom, values.heardFromDetail);
  const damage = damageText(values);
  const shown = estimate ? `${rangeText(estimate.total.low, estimate.total.high)} (estimate shown on the form)` : '';
  const message = values.message || 'None provided';
  const phoneHref = `tel:${values.phone.replace(/[^\d+]/g, '')}`;
  const emailHref = `mailto:${encodeURIComponent(values.email).replace(/%40/g, '@')}`;
  const customer = [
    { label: 'Name', value: values.fullName },
    { label: 'Phone', value: values.phone, href: phoneHref },
    { label: 'Email', value: values.email, href: emailHref },
  ];
  const requestType = requestTypes[values.requestType];
  const heading =
    values.requestType === 'urgent'
      ? 'URGENT service request'
      : values.requestType === 'quotation'
        ? 'New quotation request'
        : 'New service request';
  const requested = [
    { label: 'Type of request', value: requestType },
    { label: 'Service', value: service.name },
    { label: 'Vehicle', value: values.vehicle },
    ...(values.vinNumber ? [{ label: 'VIN', value: values.vinNumber }] : []),
    ...(values.plateNumber ? [{ label: 'Plate No.', value: values.plateNumber }] : []),
    ...(values.cameraFeatures ? [{ label: 'Camera features', value: `${values.cameraFeatures} (ADAS calibration may be needed)` }] : []),
    {
      label: 'Location',
      value: values.location,
      href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(values.location)}`,
    },
    { label: 'Preferred date', value: preferredDate },
    ...(heard ? [{ label: 'Heard about us', value: heard }] : []),
    ...(damage ? [{ label: 'Damage', value: damage }] : []),
    ...(shown ? [{ label: 'Estimate', value: shown }] : []),
    ...(photoCount ? [{ label: 'Photos', value: `${photoCount} attached` }] : []),
  ];
  const confirmation =
    'This is a request; the appointment requires confirmation.';
  const text = [
    `${heading} — Total Mobile Install`,
    `Type of request: ${requestType}`,
    `Name: ${values.fullName}`,
    `Phone: ${values.phone}`,
    `Email: ${values.email}`,
    `Service: ${service.name}`,
    `Vehicle: ${values.vehicle}`,
    values.vinNumber && `VIN: ${values.vinNumber}`,
    values.plateNumber && `Plate No.: ${values.plateNumber}`,
    values.cameraFeatures && `Camera features: ${values.cameraFeatures} (ADAS calibration may be needed)`,
    `Location: ${values.location}`,
    `Preferred date: ${preferredDate}`,
    heard && `Heard about us: ${heard}`,
    damage && `Damage: ${damage}`,
    shown && `Estimate: ${shown}`,
    photoCount && `Photos: ${photoCount} attached`,
    `Message: ${message}`,
    confirmation,
  ]
    .filter(Boolean)
    .join('\n');
  // Same premium layout as the customer emails (appointmentEmail.mjs).
  const urgent = values.requestType === 'urgent';
  const estimateLines = estimate ? estimate.lines.map((l) => ({ label: l.label, amount: range(l.low, l.high) })) : [];
  if (estimate?.tax?.rate) estimateLines.push({ label: `Tax (${estimate.tax.rate}%)`, amount: range(estimate.tax.low, estimate.tax.high) });
  const html = emailShell({
    preheader: `${heading}: ${values.fullName}, ${service.name}, ${values.vehicle}`,
    eyebrow: urgent ? 'Urgent' : { quotation: 'Quotation', appointment: 'Appointment' }[values.requestType] || 'Request',
    heading,
    intro: `${values.fullName} sent a request for ${service.name.toLowerCase()} at ${values.location}. Received ${formatReceived(receivedAt)}.`,
    body: [
      facts('Customer', customer),
      facts('Request', requested.filter((row) => !['Heard about us', 'Estimate'].includes(row.label))),
      estimate
        ? receipt({ kind: 'Estimate shown to the customer', lines: estimateLines, total: range(estimate.total.low, estimate.total.high), totalLabel: 'Estimated total' })
        : '',
      facts('More', [
        { label: 'Message', value: message },
        ...(heard ? [{ label: 'Heard about us', value: heard }] : []),
      ]),
      para(confirmation, { muted: true }),
    ].join('\n'),
    action: adminUrl ? button('Open in admin', adminUrl) : button(`Call ${values.fullName.split(/\s+/)[0]}`, phoneHref),
    links: adminUrl ? [textLink(`Call ${values.phone}`, phoneHref), textLink('Reply by email', emailHref)] : [textLink('Reply by email', emailHref)],
    help: false,
    footerPlace: business.address,
  });
  return {
    subject: `${{ urgent: 'Urgent / Rush', appointment: 'Appointment', quotation: 'Quotation' }[values.requestType]} - ${service.name} - ${values.fullName}`,
    text,
    html,
  };
}

// The customer's copy now lives with the other customer emails (appointmentEmail.mjs).
export { buildCustomerCopyEmail } from './appointmentEmail.mjs';
import { button, emailShell, facts, para, range, receipt, textLink } from './appointmentEmail.mjs';
