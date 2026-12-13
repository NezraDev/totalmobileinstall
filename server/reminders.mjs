// Emails each customer with a confirmed (Booked) appointment tomorrow a reminder.
// Runs once a day from netlify/functions/send-reminders.mjs, and on demand from
// the admin Calendar ("Send tomorrow's reminders"). A reminder is sent once per
// booked time: reminder_sent_for remembers "date|window", so a request moved to
// a new day gets a new reminder, and running twice never sends twice.
import { addDays, centralNow } from '../src/content/schedule.js';
import { buildAppointmentEmail } from './appointmentEmail.mjs';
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
