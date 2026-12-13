// Before a Netlify build: fetch the booking schedule the owner saved in admin
// Settings (through the deployed site's public /api/availability) and write it
// to src/content/publishedSchedule.js, so opening hours on the pages follow it.
// Outside Netlify, or if the site can't be reached, the file is left as it is.
import fs from 'node:fs/promises';
import { checkSchedule, openingHours } from '../src/content/schedule.js';

const FILE = new URL('../src/content/publishedSchedule.js', import.meta.url);
const base = process.env.NETLIFY === 'true' ? process.env.DEPLOY_PRIME_URL || process.env.URL : process.env.TMI_SCHEDULE_FROM;

if (!base) {
  console.log('Opening hours: using src/content/publishedSchedule.js as it is.');
} else {
  try {
    const response = await fetch(new URL('/api/availability', base), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const { errors, schedule } = checkSchedule((await response.json()).schedule);
    if (errors.length) throw new Error('the saved schedule is not valid');
    const source = (await fs.readFile(FILE, 'utf8')).split('export default')[0];
    await fs.writeFile(FILE, `${source}export default ${JSON.stringify(schedule, null, 2)};\n`);
    const hours = openingHours(schedule);
    console.log(`Opening hours: ${hours.dayText}, ${hours.timeText} (from admin Settings).`);
  } catch (error) {
    console.warn(`Opening hours: could not read the saved schedule (${error.message}); keeping the current file.`);
  }
}
