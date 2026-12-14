import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Phone } from 'lucide-react';
import PageIntro from '../../components/ui/PageIntro';
import PageMeta from '../../components/ui/PageMeta';
import { data } from './data';

// The shop's Omega EDI Web Quoter, embedded. Quotes made here go into Omega,
// not into our admin page.
export default function InstantQuote() {
  const frameRef = useRef(null);
  useEffect(() => {
    // Omega asks the page to scroll back to the quoter when it moves between steps.
    const onMessage = (event) => {
      if (event.origin !== data.quoterOrigin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type === 'omega-webquoter-scroll-top')
        frameRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  return (
    <>
      <PageMeta {...data.seo} />
      <PageIntro title={data.title} description={data.description} />
      <section className="section page-section request-section">
        <div className="container quote-page">
          <iframe
            ref={frameRef}
            className="omega-quoter"
            title="Instant auto glass quote"
            src={data.quoterUrl}
            loading="lazy"
          />
          <p className="omega-note">
            Prefer to talk it through? <a href={data.phoneHref}><Phone size={16} aria-hidden="true" /> Call {data.phone}</a>, or{' '}
            <Link to="/book-service">send a service request</Link> and our team will get back to you.
          </p>
        </div>
      </section>
    </>
  );
}
