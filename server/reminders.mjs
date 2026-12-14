// Emails each customer with a confirmed (Booked) appointment tomorrow a reminder.
// Runs once a day from netlify/functions/send-reminders.mjs, and on demand from
// the admin Calendar ("Send tomorrow's reminders"). A reminder is sent once per
// booked time: reminder_sent_for remembers "date|window", so a request moved to
// a new day gets a new reminder, and running twice never sends twice.
import { addDays, centralNow } from '../src/content/schedule.js';
import { buildAppointmentEmail, buildQuoteFollowUpEmail, buildReviewEmail } from './appointmentEmail.mjs';
import { createQuoteToken } from './quote.mjs';
import { loadSchedule } from './schedule.mjs';
import { loadTechnicians, technicianNames } from './technicians.mjs';

export const slotOf = (row) =>
  row?.preferred_date && row?.preferred_window ? `${row.preferred_date}|${row.preferred_window}` : '';

export async function sendReminders({ db, sendMail, now = Date.now() }) {
  if (!db || !sendMail) return { day: null, sent: 0, failed: 0, skipped: 'not set up' };
  const day = addDays(centralNow(now).date, 1);
  const [rows, schedule, team] = await Promise.all([
    db.select('requests', { preferred_date: `eq.${day}`, status: 'eq.booked' }),
    loadSchedule(db),
    loadTechnicians(db),
  ]);
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    const slot = slotOf(row);
    if (!slot || !row.email || row.reminder_sent_for === slot) continue;
    try {
      await sendMail({ to: row.email, ...buildAppointmentEmail({ kind: 'reminder', row, schedule, technicians: technicianNames(row.technician_ids, team) }) });
      await db.update('requests', { id: `eq.${row.id}` }, { reminder_sent_for: slot });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error('[reminders] Reminder could not be sent', { errorType: error?.name || 'unknown' });
    }
  }
  return { day, sent, failed };
}

export const QUOTE_FOLLOW_UP_DAYS = 3;

/**
 * Quotes sent 3+ days ago that nobody has booked or declined get one friendly
 * follow-up with the same booking link. Sending an updated quote allows another.
 */
export async function sendQuoteFollowUps({ db, sendMail, now = Date.now(), secret, base }) {
  if (!db || !sendMail || !secret || !base) return { sent: 0, failed: 0, skipped: 'not set up' };
  const before = new Date(now - QUOTE_FOLLOW_UP_DAYS * 86_400_000).toISOString();
  const rows = await db.select('requests', {
    request_type: 'eq.quotation',
    quote_accepted_at: 'is.null',
    quote_declined_at: 'is.null',
    quote_followup_at: 'is.null',
    quote_sent_at: `lt.${before}`,
  });
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    if (!['new', 'contacted'].includes(row.status) || !row.email || !row.quote?.v) continue;
    const link = `${base}/book-appointment?t=${createQuoteToken({ secret, id: row.id, version: row.quote.v, now })}`;
    try {
      await sendMail({ to: row.email, ...buildQuoteFollowUpEmail({ row, link }) });
      await db.update('requests', { id: `eq.${row.id}` }, { quote_followup_at: new Date(now).toISOString() });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error('[reminders] Quote follow-up could not be sent', { errorType: error?.name || 'unknown' });
    }
  }
  return { sent, failed };
}

export const QUOTE_EXPIRY_DAYS = 30;

/**
 * Daily status housekeeping, so the team doesn't move cards by hand:
 *  - a Booked appointment whose day has passed becomes Done, and the customer
 *    gets the review email (once);
 *  - an appointment that was never confirmed and whose day has passed becomes Done;
 *  - a quote nobody booked within 30 days (its link has expired) becomes Done.
 * Each automatic close adds a line to the team notes saying why.
 */
/** Unfinished-request leads are kept for 30 days. */
export async function removeOldLeads({ db, now = Date.now() }) {
  try {
    await db.remove('request_leads', { created_at: `lt.${new Date(now - 30 * 86_400_000).toISOString()}` });
  } catch (error) {
    console.error('[reminders] Old leads could not be removed', { errorType: error?.name || 'unknown' });
  }
}

export async function updateStatuses({ db, sendMail, now = Date.now() }) {
  if (!db) return { done: 0, missed: 0, expired: 0, reviews: 0 };
  const today = centralNow(now).date;
  const stamp = new Date(now).toISOString();
  const note = (row, text) => [row.notes, `[Auto ${today}] ${text}`].filter(Boolean).join('\n').slice(-2000);
  const team = await loadTechnicians(db);
  let done = 0;
  let missed = 0;
  let expired = 0;
  let reviews = 0;

  for (const row of await db.select('requests', { status: 'eq.booked', preferred_date: `lt.${today}` })) {
    const patch = { status: 'closed', notes: note(row, 'Marked Done: the appointment day has passed.') };
    if (sendMail && row.email && !row.review_sent_at) {
      try {
        await sendMail({ to: row.email, ...buildReviewEmail({ row, technicians: technicianNames(row.technician_ids, team) }) });
        patch.review_sent_at = stamp;
        reviews += 1;
      } catch (error) {
        console.error('[status] Review email failed', { errorType: error?.name || 'unknown' });
      }
    }
    await db.update('requests', { id: `eq.${row.id}` }, patch);
    done += 1;
  }

  for (const status of ['new', 'contacted']) {
    for (const row of await db.select('requests', { status: `eq.${status}`, request_type: 'eq.appointment', preferred_date: `lt.${today}` })) {
      await db.update('requests', { id: `eq.${row.id}` }, { status: 'closed', notes: note(row, 'Closed: the requested day passed without a confirmation.') });
      missed += 1;
    }
  }

  const tooOld = new Date(now - QUOTE_EXPIRY_DAYS * 86_400_000).toISOString();
  const quotes = await db.select('requests', {
    request_type: 'eq.quotation',
    quote_accepted_at: 'is.null',
    quote_declined_at: 'is.null',
    quote_sent_at: `lt.${tooOld}`,
  });
  for (const row of quotes) {
    if (!['new', 'contacted'].includes(row.status)) continue;
    await db.update('requests', { id: `eq.${row.id}` }, { status: 'closed', notes: note(row, `Closed: the quote wasn't booked within ${QUOTE_EXPIRY_DAYS} days.`) });
    expired += 1;
  }
  return { done, missed, expired, reviews };
}
