// Appointment windows and booking rules, shared by the request form, the
// server (validation and availability) and the admin calendar.
// Hours follow business.hours: Monday to Friday, 7 AM to 5 PM, Central Time.

export const TIMEZONE = 'America/Chicago';

export const appointmentWindows = [
  { id: 'morning', label: 'Morning', time: '7–10 AM', start: 7 },
  { id: 'midday', label: 'Midday', time: '10 AM–1 PM', start: 10 },
  { id: 'afternoon', label: 'Afternoon', time: '1–5 PM', start: 13 },
];
export const windowIds = appointmentWindows.map((w) => w.id);
export const findWindow = (id) => appointmentWindows.find((w) => w.id === id);
export const windowText = (id) => {
  const w = findWindow(id);
  return w ? `${w.label} (${w.time})` : '';
};

/** One job per window. The database enforces this with a unique index. */
export const WINDOW_CAPACITY = 1;
/** Customers can book this many days ahead. */
export const BOOKING_DAYS_AHEAD = 60;
/** A same-day window must start at least this many hours from now. */
export const LEAD_HOURS = 2;
/** Requests in these statuses hold their window; closed and spam free it. */
export const HOLDING_STATUSES = ['new', 'contacted', 'booked'];

/** Today's date (YYYY-MM-DD) and hour in New Orleans. */
export function centralNow(now = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** Calendar arithmetic on YYYY-MM-DD strings, independent of the viewer's time zone. */
export const parseDay = (date) => new Date(`${date}T12:00:00Z`);
export const formatDay = (d) => d.toISOString().slice(0, 10);
export const addDays = (date, n) => {
  const d = parseDay(date);
  d.setUTCDate(d.getUTCDate() + n);
  return formatDay(d);
};
export const isRealDate = (date) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && formatDay(parseDay(date)) === date;
export const isWeekday = (date) => {
  const day = parseDay(date).getUTCDay();
  return day >= 1 && day <= 5;
};
export const lastBookableDate = (now = Date.now()) =>
  addDays(centralNow(now).date, BOOKING_DAYS_AHEAD);

/** Whether a window on this date can still be requested (ignoring other bookings). */
export function windowOpen(date, id, now = Date.now()) {
  const w = findWindow(id);
  if (!w || !isRealDate(date) || !isWeekday(date)) return false;
  const today = centralNow(now);
  if (date < today.date || date > lastBookableDate(now)) return false;
  if (date === today.date) return w.start - today.hour >= LEAD_HOURS;
  return true;
}

/** Whether any window on this date can still be requested (ignoring other bookings). */
export const dateOpen = (date, now = Date.now()) =>
  windowIds.some((id) => windowOpen(date, id, now));
