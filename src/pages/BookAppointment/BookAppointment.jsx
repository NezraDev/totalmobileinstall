import { useEffect, useState } from 'react';
import { CheckCircle2, LoaderCircle, Phone } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import PageIntro from '../../components/ui/PageIntro';
import PageMeta from '../../components/ui/PageMeta';
import AppointmentPicker from '../../components/ui/AppointmentPicker';
import { fetchAvailability } from '../../integrations/scheduleClient';
import { bookQuote, fetchQuote } from '../../integrations/quoteClient';
import { DEFAULT_SCHEDULE, windowText } from '../../content/schedule';
import { data } from './data';

// Reached from the "Book your appointment" button in a quotation email.
// Shows the quote, then the same calendar as the request form. The chosen time
// is held until the team confirms it.
const STOPPED = {
  replaced:
    'We sent you an updated quote. Please use the link in the newest email.',
  expired:
    'This booking link has expired. Please call us and we’ll set up your appointment.',
  closed: 'This quote is no longer open for booking. Please call us.',
  invalid:
    'This booking link isn’t valid. Please check the link in your email, or call us.',
};
const longDay = (date) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));

export default function BookAppointment() {
  const [params] = useSearchParams();
  const token = params.get('t') || '';
  const [quote, setQuote] = useState({ state: 'loading' });
  const [slots, setSlots] = useState({
    state: 'loading',
    taken: {},
    schedule: DEFAULT_SCHEDULE,
  });
  const [slotsVersion, setSlotsVersion] = useState(0);
  const [choice, setChoice] = useState({ date: '', window: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return setQuote({ state: 'invalid' });
    fetchQuote(token)
      .then((q) => setQuote({ state: q.status, ...q }))
      .catch((e) =>
        setQuote({
          state: e.body?.status || 'invalid',
          message: e.status ? '' : e.message,
        }),
      );
  }, [token]);
  useEffect(() => {
    if (quote.state !== 'open') return undefined;
    const controller = new AbortController();
    fetchAvailability({ signal: controller.signal })
      .then(({ taken, schedule }) =>
        setSlots({ state: 'ready', taken, schedule }),
      )
      .catch(
        () =>
          !controller.signal.aborted &&
          setSlots({ state: 'failed', taken: {}, schedule: DEFAULT_SCHEDULE }),
      );
    return () => controller.abort();
  }, [quote.state, slotsVersion]);

  async function book() {
    if (!choice.date || !choice.window)
      return setError('Choose a day and a time window first.');
    setSending(true);
    setError('');
    try {
      const booked = await bookQuote({
        token,
        date: choice.date,
        window: choice.window,
      });
      setQuote({ state: 'booked', ...booked, justBooked: true });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(e.message);
      if (e.body?.status === 'taken') {
        setChoice((c) => ({ ...c, window: '' }));
        setSlotsVersion((n) => n + 1);
      } else if (e.body?.status && e.body.status !== 'taken')
        setQuote((q) => ({ ...q, state: e.body.status }));
    } finally {
      setSending(false);
    }
  }

  const call = (
    <a className="button button-secondary" href={data.phoneHref}>
      <Phone size={18} aria-hidden="true" /> Call {data.phone}
    </a>
  );
  return (
    <>
      <PageMeta {...data.seo} />
      <PageIntro title={data.title} description={data.description} />
      <section className="section page-section request-section">
        <div className="container quote-page">
          {quote.state === 'loading' && (
            <p className="quote-status" role="status">
              <LoaderCircle className="spin" size={20} aria-hidden="true" />{' '}
              Loading…
            </p>
          )}

          {STOPPED[quote.state] && (
            <div className="quote-card quote-stopped" role="alert">
              <h2>We can’t book from this link</h2>
              <p>{quote.message || STOPPED[quote.state]}</p>
              {call}
            </div>
          )}

          {quote.state === 'booked' && (
            <div className="quote-card form-success" role="status">
              <CheckCircle2 size={40} aria-hidden="true" />
              <h2>
                {quote.justBooked
                  ? 'Your time is held'
                  : 'You’ve already booked a time'}
              </h2>
              {quote.booked && (
                <p className="quote-booked">{quote.booked.text}</p>
              )}
              <p>
                Our team will confirm the appointment with you shortly. You’ll
                get a confirmation email once it’s confirmed.
              </p>
              {call}
            </div>
          )}

          {quote.state === 'open' && quote.kind === 'rebook' && (
            <div className="quote-card">
              <h2>
                {quote.firstName
                  ? `${quote.firstName}, we’re sorry for the change`
                  : 'We’re sorry for the change'}
              </h2>
              <p className="quote-meta">
                {quote.service} · {quote.vehicle}
              </p>
              <p>
                We can no longer keep your earlier appointment.
                {quote.reason ? ` ${quote.reason}` : ''} Please pick any open
                time below and our team will confirm it with you.
              </p>
            </div>
          )}

          {quote.state === 'open' && (
            <>
              {quote.kind !== 'rebook' && (
                <div className="quote-card">
                  <h2>
                    {quote.firstName
                      ? `${quote.firstName}, here’s your quote`
                      : 'Your quote'}
                  </h2>
                  <p className="quote-meta">
                    {quote.service} · {quote.vehicle}
                  </p>
                  <table className="quote-table">
                    <tbody>
                      {quote.items.map((item, i) => (
                        <tr key={i}>
                          <td>{item.label}</td>
                          <td>{item.amount}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total</th>
                        <td>{quote.total}</td>
                      </tr>
                    </tfoot>
                  </table>
                  {quote.note && <p className="quote-note">{quote.note}</p>}
                </div>
              )}

              <div className="quote-card">
                <h2 id="quote-pick">Pick a day and time</h2>
                <p className="quote-meta" id="quote-pick-hint">
                  Times are New Orleans time. We hold your time and our team
                  confirms it with you.
                </p>
                {/* form-field: the picker's window styles live under the form's field styles. */}
                <div className="form-field quote-picker">
                  <AppointmentPicker
                    id="quote-slot"
                    date={choice.date}
                    window={choice.window}
                    taken={slots.taken}
                    schedule={slots.schedule}
                    status={slots.state}
                    required
                    invalid={Boolean(error)}
                    describedBy="quote-pick quote-pick-hint"
                    onChange={(next) => {
                      setChoice(next);
                      setError('');
                    }}
                  />
                </div>
                {error && (
                  <p className="field-error quote-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="quote-actions">
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={book}
                    disabled={sending}
                  >
                    {sending
                      ? 'Booking…'
                      : choice.date && choice.window
                        ? `Book ${longDay(choice.date).split(',')[0]}, ${windowText(choice.window, slots.schedule)}`
                        : 'Book this time'}
                  </button>
                  {call}
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}
