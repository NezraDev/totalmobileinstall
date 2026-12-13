// Emails each customer with a confirmed (Booked) appointment tomorrow a reminder.
// Runs once a day from netlify/functions/send-reminders.mjs, and on demand from
// the admin Calendar ("Send tomorrow's reminders"). A reminder is sent once per
// booked time: reminder_sent_for remembers "date|window", so a request moved to
// a new day gets a new reminder, and running twice never sends twice.
import { addDays, centralNow } from '../src/content/schedule.js';
import { buildAppointmentEmail, buildQuoteFollowUpEmail } from './appointmentEmail.mjs';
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
