// Daily at 16:00 UTC (10 AM in New Orleans in winter, 11 AM in summer): email a
// reminder to customers whose confirmed appointment is tomorrow, and follow up on
// quotes nobody has booked after 3 days.
// Netlify only runs scheduled functions on the published production deploy.
import { createDb } from '../../server/db.mjs';
import { defaultMailer } from '../../server/admin.mjs';
import { removeOldLeads, sendQuoteFollowUps, sendReminders, updateStatuses } from '../../server/reminders.mjs';

export const config = { schedule: '0 16 * * *' };

export default async () => {
  const db = createDb(process.env);
  const sendMail = defaultMailer(process.env);
  const result = await sendReminders({ db, sendMail });
  // Quotes nobody has booked after 3 days get one follow-up with their booking link.
  const followUps = await sendQuoteFollowUps({
    db,
    sendMail,
    secret: process.env.ACTION_TOKEN_SECRET,
    base: String(process.env.QUOTE_BASE_URL || process.env.URL || '').replace(/\/+$/, ''),
  });
  // Move finished, missed and expired requests to Done automatically.
  const statuses = await updateStatuses({ db, sendMail });
  await removeOldLeads({ db });
  console.log('[reminders] Done', { ...result, followUps, statuses });
  return new Response(null, { status: 204 });
};
