import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  DEFAULT_SCHEDULE,
  addDays,
  centralNow,
  dateOpen,
  hoursText,
  lastBookableDate,
  parseDay,
  scheduleWindows,
  windowOpen,
} from '../../content/schedule';

// Hand-built date and time-window picker (no library). The owner's schedule
// (admin Settings) decides the windows, working days, closed dates and how far
// ahead people can book; windows another request holds show as Taken.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const monthKey = (date) => date.slice(0, 7);
const longDate = (date, opts = { weekday: 'long', month: 'long', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(parseDay(date));
const shiftMonth = (key, n) => {
  const d = parseDay(`${key}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/** All dates shown for a month, padded to whole weeks (Sunday first). */
function monthDays(key) {
  const first = `${key}-01`;
  const start = addDays(first, -parseDay(first).getUTCDay());
  const days = [];
  for (let d = start; days.length < 42; d = addDays(d, 1)) {
    if (days.length >= 35 && monthKey(d) !== key) break;
    days.push(d);
  }
  return days;
}

export default function AppointmentPicker({
  id,
  date,
  window: windowId,
  taken = {},
  schedule = DEFAULT_SCHEDULE,
  status = 'ready',
  required = false,
  invalid = false,
  describedBy,
  onChange,
}) {
  // Today's date is only known in the browser; the prerendered page shows the month shell.
  const [now, setNow] = useState(null);
  useEffect(() => setNow(Date.now()), []);
  const today = now ? centralNow(now).date : null;
  const last = now ? lastBookableDate(now, schedule) : null;
  const windows = scheduleWindows(schedule);
  const ready = Boolean(now) && status !== 'loading';
  const [month, setMonth] = useState(null);
  const [focused, setFocused] = useState(null);
  const gridRef = useRef(null);
  const moveFocusRef = useRef(false);

  useEffect(() => {
    if (!today) return;
    setMonth((m) => m || monthKey(date && date >= today ? date : today));
  }, [today, date]);

  const freeWindows = (d) =>
    windows.filter((w) => windowOpen(d, w.id, now, schedule) && !(taken[d] || []).includes(w.id));
  const selectable = (d) => ready && dateOpen(d, now, schedule) && freeWindows(d).length > 0;

  // Keep keyboard focus on a sensible day in the visible month.
  const days = month ? monthDays(month) : [];
  const inMonth = days.filter((d) => monthKey(d) === month);
  const tabDay =
    (focused && monthKey(focused) === month && focused) ||
    (date && monthKey(date) === month && date) ||
    inMonth.find(selectable) ||
    inMonth[0];

  useEffect(() => {
    if (!moveFocusRef.current) return;
    moveFocusRef.current = false;
    gridRef.current?.querySelector(`[data-day="${tabDay}"]`)?.focus();
  });

  const pick = (d) => {
    if (!selectable(d)) return;
    const keep = windowId && freeWindows(d).some((w) => w.id === windowId);
    onChange({ date: d, window: keep ? windowId : '' });
  };

  function onKey(event, d) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    let next = null;
    if (step) next = addDays(d, step);
    else if (event.key === 'Home') next = addDays(d, -parseDay(d).getUTCDay());
    else if (event.key === 'End') next = addDays(d, 6 - parseDay(d).getUTCDay());
    else if (event.key === 'PageUp' || event.key === 'PageDown') {
      const target = shiftMonth(monthKey(d), event.key === 'PageUp' ? -1 : 1);
      next = `${target}-${String(Math.min(Number(d.slice(8)), 28)).padStart(2, '0')}`;
    }
    if (!next) return;
    event.preventDefault();
    if (next < `${monthKey(today)}-01` || next > last) return;
    setFocused(next);
    setMonth(monthKey(next));
    moveFocusRef.current = true;
  }

  const canPrev = month && today && month > monthKey(today);
  const canNext = month && last && month < monthKey(last);
  const selected = date;
  const chosen = windows.find((w) => w.id === windowId);
  const monthLabel = month
    ? new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parseDay(`${month}-01`))
    : '';

  return (
    <div className="appt" id={id} aria-describedby={describedBy}>
      <div className="appt-calendar" aria-busy={!ready}>
        <div className="appt-head">
          <button
            type="button"
            className="appt-nav"
            onClick={() => setMonth(shiftMonth(month, -1))}
            disabled={!canPrev}
            aria-label="Previous month"
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h4 className="appt-month" aria-live="polite">
            {monthLabel || ' '}
          </h4>
          <button
            type="button"
            className="appt-nav"
            onClick={() => setMonth(shiftMonth(month, 1))}
            disabled={!canNext}
            aria-label="Next month"
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <table className="appt-grid" ref={gridRef} role="grid" aria-label={monthLabel ? `${monthLabel}, choose a day` : 'Choose a day'}>
          <thead>
            <tr>
              {WEEKDAYS.map((w) => (
                <th key={w} scope="col" abbr={w}>
                  {w.slice(0, 2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: days.length / 7 }, (_, row) => (
              <tr key={row}>
                {days.slice(row * 7, row * 7 + 7).map((d) => {
                  const outside = monthKey(d) !== month;
                  const open = selectable(d);
                  const full = ready && dateOpen(d, now, schedule) && !open;
                  const left = open ? freeWindows(d).length : 0;
                  return (
                    <td key={d} role="gridcell" aria-selected={d === selected}>
                      {outside ? null : (
                        <button
                          type="button"
                          data-day={d}
                          className={`appt-day${d === selected ? ' is-selected' : ''}${d === today ? ' is-today' : ''}${full ? ' is-full' : ''}`}
                          tabIndex={d === tabDay ? 0 : -1}
                          aria-disabled={!open}
                          aria-pressed={d === selected}
                          aria-label={`${longDate(d)}${d === today ? ', today' : ''}${open ? `, ${left} ${left === 1 ? 'window' : 'windows'} open` : full ? ', fully booked' : ', unavailable'}`}
                          onClick={() => pick(d)}
                          onKeyDown={(e) => onKey(e, d)}
                          onFocus={() => setFocused(d)}
                        >
                          {Number(d.slice(8))}
                          {open && <span className="appt-dot" aria-hidden="true" />}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="appt-legend">
          <span>
            <span className="appt-dot" aria-hidden="true" /> Open
          </span>
          <span>{hoursText(schedule)}</span>
        </p>
      </div>

      <fieldset className="appt-windows" aria-invalid={invalid || undefined}>
        <legend>
          {date && selectable(date) ? longDate(date) : 'Choose a day first'}
          {required && <span aria-hidden="true"> *</span>}
        </legend>
        {status === 'failed' && (
          <p className="appt-note">We couldn’t check which times are taken. Pick any window and we’ll confirm it with you.</p>
        )}
        <div className="appt-window-list">
          {windows.map((w) => {
            const isTaken = date && (taken[date] || []).includes(w.id);
            const isOpen = date && ready && windowOpen(date, w.id, now, schedule) && !isTaken;
            return (
              <label key={w.id} className={`appt-window${windowId === w.id ? ' is-selected' : ''}${isOpen ? '' : ' is-off'}`}>
                <input
                  type="radio"
                  name={`${id}-window`}
                  value={w.id}
                  checked={windowId === w.id}
                  disabled={!isOpen}
                  onChange={() => onChange({ date, window: w.id })}
                />
                <span className="appt-window-name">{w.label}</span>
                <span className="appt-window-time">{w.time}</span>
                {date && !isOpen && (
                  <span className="appt-window-flag">{isTaken ? 'Taken' : 'Unavailable'}</span>
                )}
              </label>
            );
          })}
        </div>
        {date && chosen && (
          <p className="appt-summary">
            Requested: <strong>{longDate(date)}, {chosen ? `${chosen.label.toLowerCase()} (${chosen.time})` : ''}</strong>.
            {!required && (
              <button type="button" className="appt-clear" onClick={() => onChange({ date: '', window: '' })}>
                Clear
              </button>
            )}
          </p>
        )}
      </fieldset>
    </div>
  );
}
