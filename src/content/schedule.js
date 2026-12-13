// Appointment booking rules, shared by the request form, the server (validation
// and availability), the emails and the admin calendar.
//
// The owner edits these in the admin Settings page; they are saved in the
// site_settings table (key "schedule"). DEFAULT_SCHEDULE is used until then, and
// whenever the saved settings can't be read.
//
// A time window's id is its start and end time, e.g. "0700-1000". Editing a
// window's times makes a new window, so earlier bookings keep their real times.

export const TIMEZONE = 'America/Chicago';

/** One job per window. The database enforces this with a unique index. */
export const WINDOW_CAPACITY = 1;
/** Requests in these statuses hold their window; closed and spam free it. */
export const HOLDING_STATUSES = ['new', 'contacted', 'booked'];

export const DEFAULT_SCHEDULE = Object.freeze({
  windows: [
    { name: 'Morning', start: '07:00', end: '10:00' },
    { name: 'Midday', start: '10:00', end: '13:00' },
    { name: 'Afternoon', start: '13:00', end: '17:00' },
  ],
  // 0 = Sunday ... 6 = Saturday
  days: [1, 2, 3, 4, 5],
  daysAhead: 60,
  leadHours: 2,
  closedDates: [],
});

export const SCHEDULE_LIMITS = Object.freeze({
  windows: 8,
  name: 24,
  closedDates: 100,
  daysAhead: [1, 180],
  leadHours: [0, 72],
});

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WINDOW_ID = /^([01]\d|2[0-3])([0-5]\d)-([01]\d|2[0-4])([0-5]\d)$/;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const windowIdOf = (start, end) => `${start.replace(':', '')}-${end.replace(':', '')}`;

/** "7 AM", "10:30 AM", "12 PM". */
export function clockText(minutes, withPeriod = true) {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const hour12 = h % 12 || 12;
  const text = m ? `${hour12}:${String(m).padStart(2, '0')}` : String(hour12);
  return withPeriod ? `${text} ${h < 12 ? 'AM' : 'PM'}` : text;
}
/** "7–10 AM", "10 AM–1 PM". */
export function rangeText(start, end) {
  const samePeriod = start < 12 * 60 === end < 12 * 60 && end < 24 * 60;
  return samePeriod
    ? `${clockText(start, false)}–${clockText(end)}`
    : `${clockText(start)}–${clockText(end)}`;
}

/**
 * Checks settings from the admin page. Returns the cleaned schedule (windows
 * sorted by start time) and a list of problems written for the owner.
 */
export function checkSchedule(raw) {
  const errors = [];
  const input = raw && typeof raw === 'object' ? raw : {};
  const windows = (Array.isArray(input.windows) ? input.windows : []).map((w, i) => ({
    name: String(w?.name ?? '').trim(),
    start: String(w?.start ?? ''),
    end: String(w?.end ?? ''),
    row: i + 1,
  }));
  if (!windows.length) errors.push('Add at least one time window.');
  if (windows.length > SCHEDULE_LIMITS.windows)
    errors.push(`Use at most ${SCHEDULE_LIMITS.windows} time windows.`);
  for (const w of windows) {
    if (!w.name) errors.push(`Window ${w.row}: give it a name, like Morning.`);
    else if (w.name.length > SCHEDULE_LIMITS.name)
      errors.push(`Window ${w.row}: keep the name to ${SCHEDULE_LIMITS.name} characters.`);
    if (!TIME.test(w.start) || !TIME.test(w.end)) errors.push(`Window ${w.row}: choose a start and end time.`);
    else if (toMinutes(w.end) <= toMinutes(w.start))
      errors.push(`${w.name || `Window ${w.row}`}: the end time must be after the start time.`);
  }
  const timed = windows.filter((w) => TIME.test(w.start) && TIME.test(w.end));
  const sorted = [...timed].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  for (let i = 1; i < sorted.length; i += 1)
    if (toMinutes(sorted[i].start) < toMinutes(sorted[i - 1].end))
      errors.push(`${sorted[i - 1].name || 'A window'} and ${sorted[i].name || 'the next window'} overlap. Windows can't share time.`);

  const days = [...new Set((Array.isArray(input.days) ? input.days : []).map(Number))]
    .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    .sort((a, b) => a - b);
  if (!days.length) errors.push('Choose at least one working day.');

  const daysAhead = Number(input.daysAhead);
  const [minAhead, maxAhead] = SCHEDULE_LIMITS.daysAhead;
  if (!Number.isInteger(daysAhead) || daysAhead < minAhead || daysAhead > maxAhead)
    errors.push(`Booking ahead must be ${minAhead} to ${maxAhead} days.`);

  const leadHours = Number(input.leadHours);
  const [minLead, maxLead] = SCHEDULE_LIMITS.leadHours;
  if (!Number.isInteger(leadHours) || leadHours < minLead || leadHours > maxLead)
    errors.push(`Notice must be ${minLead} to ${maxLead} hours.`);

  const closedDates = [...new Set(Array.isArray(input.closedDates) ? input.closedDates : [])].sort();
  if (closedDates.some((d) => !isRealDate(d))) errors.push('Closed dates must be real dates.');
  if (closedDates.length > SCHEDULE_LIMITS.closedDates)
    errors.push(`Keep closed dates to ${SCHEDULE_LIMITS.closedDates} or fewer.`);

  return {
    errors,
    schedule: {
      windows: (errors.length ? windows : sorted).map(({ name, start, end }) => ({ name, start, end })),
      days,
      daysAhead,
      leadHours,
      closedDates,
    },
  };
}

/** Saved settings if they are valid, otherwise the defaults. Never throws. */
export function readSchedule(raw) {
  if (!raw) return DEFAULT_SCHEDULE;
  const { errors, schedule } = checkSchedule(raw);
  return errors.length ? DEFAULT_SCHEDULE : schedule;
}

/** Windows with their ids, display text and minutes since midnight. */
export function scheduleWindows(rules = DEFAULT_SCHEDULE) {
  return rules.windows.map((w) => {
    const start = toMinutes(w.start);
    const end = toMinutes(w.end);
    return { id: windowIdOf(w.start, w.end), label: w.name, time: rangeText(start, end), start, end };
  });
}
export const findWindow = (id, rules = DEFAULT_SCHEDULE) =>
  scheduleWindows(rules).find((w) => w.id === id);

/** Times for any window id, even one the owner has since removed. */
export function windowTime(id) {
  const m = WINDOW_ID.exec(id || '');
  return m ? rangeText(Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])) : '';
}
/** "Morning (7–10 AM)"; just "7–10 AM" for a window that is no longer listed. */
export function windowText(id, rules = DEFAULT_SCHEDULE) {
  const w = findWindow(id, rules);
  return w ? `${w.label} (${w.time})` : windowTime(id);
}

/** Today's date (YYYY-MM-DD), hour and minute in New Orleans. */
export function centralNow(now = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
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
  typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && formatDay(parseDay(date)) === date;

/** A working day that isn't marked closed. */
export const isOpenDay = (date, rules = DEFAULT_SCHEDULE) =>
  rules.days.includes(parseDay(date).getUTCDay()) && !rules.closedDates.includes(date);
export const lastBookableDate = (now = Date.now(), rules = DEFAULT_SCHEDULE) =>
  addDays(centralNow(now).date, rules.daysAhead);

/** Whether a window on this date can still be requested (ignoring other bookings). */
export function windowOpen(date, id, now = Date.now(), rules = DEFAULT_SCHEDULE) {
  const w = findWindow(id, rules);
  if (!w || !isRealDate(date) || !isOpenDay(date, rules)) return false;
  const today = centralNow(now);
  if (date < today.date || date > lastBookableDate(now, rules)) return false;
  if (date === today.date) return w.start - (today.hour * 60 + today.minute) >= rules.leadHours * 60;
  return true;
}

/** Whether any window on this date can still be requested (ignoring other bookings). */
export const dateOpen = (date, now = Date.now(), rules = DEFAULT_SCHEDULE) =>
  scheduleWindows(rules).some((w) => windowOpen(date, w.id, now, rules));

/** "Mon–Fri, 7 AM to 5 PM" for the calendar's footnote. */
export function hoursText(rules = DEFAULT_SCHEDULE) {
  const short = rules.days.map((d) => DAY_NAMES[d].slice(0, 3));
  const contiguous = rules.days.length > 2 && rules.days.every((d, i) => i === 0 || d === rules.days[i - 1] + 1);
  const dayText =
    rules.days.length === 7 ? 'Every day' : contiguous ? `${short[0]}–${short[short.length - 1]}` : short.join(', ');
  const windows = scheduleWindows(rules);
  if (!windows.length) return dayText;
  const first = Math.min(...windows.map((w) => w.start));
  const last = Math.max(...windows.map((w) => w.end));
  return `${dayText}, ${clockText(first)} to ${clockText(last)}`;
}

/**
 * Opening hours for the website pages and Google's business data, from the
 * schedule: { dayNames, dayText: "Monday to Friday", opens: "07:00",
 * closes: "17:00", timeText: "7 AM to 5 PM" }.
 */
export function openingHours(rules = DEFAULT_SCHEDULE) {
  const windows = scheduleWindows(rules);
  const first = Math.min(...windows.map((w) => w.start));
  const last = Math.max(...windows.map((w) => w.end));
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  // Runs of three or more days read "Monday to Friday"; shorter runs are listed.
  const items = [];
  let run = [];
  const flush = () => {
    if (run.length >= 3) items.push(`${DAY_NAMES[run[0]]} to ${DAY_NAMES[run[run.length - 1]]}`);
    else items.push(...run.map((d) => DAY_NAMES[d]));
    run = [];
  };
  for (const d of rules.days) {
    if (run.length && d !== run[run.length - 1] + 1) flush();
    run.push(d);
  }
  flush();
  const dayText =
    rules.days.length === 7
      ? 'Every day'
      : items.length > 1
        ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
        : items[0];
  return {
    dayNames: rules.days.map((d) => DAY_NAMES[d]),
    dayText,
    opens: hhmm(first),
    closes: hhmm(last),
    timeText: `${clockText(first)} to ${clockText(last)}`,
  };
}
