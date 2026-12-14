import { useLocation, useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import PageIntro from '../../components/ui/PageIntro';
import PageMeta from '../../components/ui/PageMeta';
import BookingForm from '../../components/sections/BookingForm';
import { data } from './data';

export default function BookService() {
  const [params] = useSearchParams();
  const query = params.toString();
  // Site links pass the pre-fill after "#" (one crawlable URL); older ?service= links still work.
  const { hash } = useLocation();
  const [request, setRequest] = useState({
    service: '',
    location: '',
    type: '',
  });
  useEffect(() => {
    const search = new URLSearchParams(query);
    const fromHash = new URLSearchParams(hash.replace(/^#/, ''));
    const read = (key) => search.get(key) || fromHash.get(key) || '';
    setRequest({
      service: read('service'),
      type: read('type'),
      location: read('location').slice(0, 180),
    });
  }, [query, hash]);
  return (
    <>
      <PageMeta {...data.seo} />
      <PageIntro title={data.title} description={data.description}></PageIntro>
      <section className="section page-section request-section">
        <div className="container">
          <div className="request-center">
            <h2>{data.formHeading}</h2>
            <p>{data.formDescription}</p>
            <BookingForm
              stepped
              key={JSON.stringify(request)}
              initialService={request.service}
              initialType={request.type}
              initialLocation={request.location}
            />
            <aside className="booking-aside">
              <h2>{data.helpHeading}</h2>
              <p>{data.helpCopy}</p>
              <div className="contact-details">
                <a className="text-link" href={data.phoneHref}>
                  {data.phone}
                </a>
                <a href={`mailto:${data.email}`}>{data.email}</a>
              </div>
              <h3>{data.hoursHeading}</h3>
              {data.hours.map((hours) => (
                <p key={hours.days}>
                  {hours.days}: {hours.time}
                </p>
              ))}
              <p className="form-note">{data.timezoneNote}</p>
              <p className="notice">{data.detailingNote}</p>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
