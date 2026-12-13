// Daily at 16:00 UTC (10 AM in New Orleans in winter, 11 AM in summer): email a
// reminder to customers whose confirmed appointment is tomorrow.
// Netlify only runs scheduled functions on the published production deploy.
import { createDb } from '../../server/db.mjs';
import { defaultMailer } from '../../server/admin.mjs';
import { sendReminders } from '../../server/reminders.mjs';

export const config = { schedule: '0 16 * * *' };

export default async () => {
  const result = await sendReminders({ db: createDb(process.env), sendMail: defaultMailer(process.env) });
  console.log('[reminders] Done', result);
  return new Response(null, { status: 204 });
};
