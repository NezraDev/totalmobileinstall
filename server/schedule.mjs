// The owner's booking schedule, saved from the admin Settings page in the
// site_settings table. Rules and defaults live in src/content/schedule.js.
import { DEFAULT_SCHEDULE, readSchedule } from '../src/content/schedule.js';

const KEY = 'schedule';

/** The saved schedule, or the defaults when there is no database or nothing saved yet. */
export async function loadSchedule(db) {
  if (!db) return DEFAULT_SCHEDULE;
  try {
    const [row] = await db.select('site_settings', { key: `eq.${KEY}` }, { limit: 1 });
    return readSchedule(row?.value);
  } catch (error) {
    console.error('[schedule] Could not read the booking schedule; using the defaults', {
      errorType: error?.name || 'unknown',
    });
    return DEFAULT_SCHEDULE;
  }
}

export async function saveSchedule(db, schedule, userId) {
  await db.insert(
    'site_settings',
    { key: KEY, value: schedule, updated_at: new Date().toISOString(), updated_by: userId || null },
    { upsertOn: 'key' },
  );
}
