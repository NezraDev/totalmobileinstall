import { Link } from 'react-router-dom';
import { Phone } from 'lucide-react';
import { business } from '../../content/business';
import { ui } from '../../content/navigation';

/** The site's two main actions, side by side: Instant Quote and Call Our Team. */
export default function QuickActions() {
  return (
    <div className="quick-actions">
      <Link className="button button-primary" to={ui.quoteHref}>
        {ui.quote}
      </Link>
      <a className="button quick-call" href={business.phoneHref}>
        <Phone size={17} aria-hidden="true" />
        {ui.callTeam}
      </a>
    </div>
  );
}
