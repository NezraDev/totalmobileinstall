import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Calculator,
  CalendarCheck,
  Clock,
  FileText,
  Mail,
  MapPin,
  Phone,
} from 'lucide-react';
import PageIntro from '../../components/ui/PageIntro';
import PageMeta from '../../components/ui/PageMeta';
import LocationMap from '../../components/sections/LocationMap';
import { data } from './data';

export default function Contact() {
  const b = data.business;
  return (
    <>
      <PageMeta {...data.seo} />
      <PageIntro title={data.title} description={data.description}></PageIntro>
      <section className="section page-section request-section">
        {/* Two columns on desktop: how to reach us, and what we can help with. */}
        <div className="container contact-layout">
          <div className="contact-aside">
            <h2>{data.detailsHeading}</h2>
            <div className="contact-details">
              <div className="contact-row">
                <Phone aria-hidden="true" />
                <div>
                  <h3>{data.phoneLabel}</h3>
                  <a href={b.phoneHref}>{b.phone}</a>
                </div>
              </div>
              <div className="contact-row">
                <Mail aria-hidden="true" />
                <div>
                  <h3>{data.emailLabel}</h3>
                  <a href={`mailto:${b.email}`}>{b.email}</a>
                </div>
              </div>
              <div className="contact-row">
                <MapPin aria-hidden="true" />
                <div>
                  <h3>{data.addressLabel}</h3>
                  <p>{b.address}</p>
                </div>
              </div>
              <div className="contact-row">
                <Clock aria-hidden="true" />
                <div>
                  <h3>{data.hoursLabel}</h3>
                  {b.hours.map((hour) => (
                    <p key={hour.days}>
                      {hour.days}: {hour.time}
                    </p>
                  ))}
                  <p className="form-note">{data.timezoneNote}</p>
                </div>
              </div>
            </div>
          </div>
          {/* Requests live on Book Service; Contact points there instead of repeating the form. */}
          <div className="contact-help">
            <h2>{data.actionsHeading}</h2>
            <p>{data.actionsDescription}</p>
            <div className="contact-actions">
              {data.actions.map((action) => {
                const Icon = {
                  book: CalendarCheck,
                  quote: FileText,
                  estimate: Calculator,
                }[action.id];
                return (
                  <Link
                    key={action.id}
                    to={action.href}
                    className={`contact-action${action.primary ? ' is-primary' : ''}`}
                  >
                    <Icon aria-hidden="true" />
                    <span>
                      <strong>{action.title}</strong>
                      <span>{action.text}</span>
                    </span>
                    <ArrowUpRight
                      className="contact-action-arrow"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>
      <section className="section page-section">
        <div className="container service-guide">
          <h2>{data.readyHeading}</h2>
          <ul>
            {data.ready.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <h2>{data.nextHeading}</h2>
          {data.next.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>
      <section className="section section-soft">
        <div className="container">
          <h2>{data.mapHeading}</h2>
          <LocationMap />
        </div>
      </section>
    </>
  );
}
