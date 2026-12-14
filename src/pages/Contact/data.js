import { business } from '../../content/business';
export const data = {
  sourceStatus:
    'Confirmed business details from supplied homepage. Introductory copy is draft editorial content.',
  seo: {
    title: 'Contact Total Mobile Install | New Orleans Auto Glass',
    description:
      'Contact Total Mobile Install, a family-owned mobile auto glass team in New Orleans, LA. Call 1-504-207-7742 or send a request for service at your location.',
    image: '/images/services/mobile-glass-work.webp',
  },
  eyebrow: 'Let us take a look',
  title: 'Good service starts with a conversation.',
  description:
    'Tell us what your vehicle needs. Our team can help you choose a service and confirm the next steps.',
  detailsHeading: 'Talk to your local team.',
  phoneLabel: 'Give us a call',
  emailLabel: 'Send us an email',
  addressLabel: 'Based in',
  hoursLabel: 'Business hours',
  timezoneNote: 'Hours are listed in New Orleans local time (Central Time).',
  actionsHeading: 'How can we help?',
  actionsDescription: 'Pick what you need. Each one takes a minute or two.',
  actions: [
    {
      id: 'book',
      title: 'Request a quote',
      text: 'Tell us about the damage and your vehicle. We send your price, then you book a day and time.',
      href: '/book-service',
      primary: true,
    },
    {
      id: 'estimate',
      title: 'Instant Quote',
      text: 'Use our online price tool to see a price right away.',
      href: '/instant-quote',
    },
  ],
  readyHeading: 'What to have ready when you contact us',
  ready: [
    'Your vehicle year, make, and model. The VIN helps us find the exact glass, and it’s printed at the bottom of the windshield on the driver’s side.',
    'Which glass is damaged and what it looks like: a chip, a crack, or glass that is shattered or broken.',
    'Where the car will be parked, so our technician can come to your home, work, or another safe spot.',
    'A few photos of the damage if you can. They help us quote faster and bring the right glass on the first visit.',
  ],
  mapHeading: 'Our 40-mile mobile service area',
  nextHeading: 'What happens after you send a request',
  next: [
    'Request a quote: the team sends your price by email. Once you agree on it, you book your day and time from that email. Want a price right away? Instant Quote shows one in our online tool, or call our team.',
    'When you book from the quote email, you choose a day and a time window that is still open. The team confirms the visit and sends a reminder the day before, so you know when the technician will arrive at your home or work.',
    'If you add your email, you get a copy of the request right away. The copy has two buttons. Urgent alerts the team that you need help now. Quotation or Inquiry asks for pricing first.',
    `You can also email quotes@totalmobileglass.com with your vehicle details and the damaged glass. The team answers during business hours: ${business.opening.dayText}, ${business.opening.timeText}. If you write outside those hours, we reply on the next working day.`,
    'If the team has not replied within 30 minutes to an hour, call 1-504-207-7742. A request is not a confirmed appointment until the team confirms the time and place with you.',
  ],
  business,
};
