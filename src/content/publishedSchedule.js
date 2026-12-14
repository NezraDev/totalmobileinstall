// The booking schedule as it was when the site was built. scripts/sync-hours.mjs
// replaces this on Netlify with the schedule the owner saved in admin Settings,
// so the opening hours on the pages and in Google's business data match it.
// Locally it stays the default schedule.
export default {
  windows: [
    { name: 'Morning', start: '07:00', end: '10:00' },
    { name: 'Midday', start: '10:00', end: '13:00' },
    { name: 'Afternoon', start: '13:00', end: '17:00' },
  ],
  days: [1, 2, 3, 4, 5],
  daysAhead: 60,
  leadHours: 2,
  closedDates: [],
};
