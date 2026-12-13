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
  formHeading: 'Tell us what you need.',
  formDescription:
    'Share your vehicle details and service location. Our team can confirm availability and next steps.',
  mapHeading: 'Our 40-mile mobile service area',
  nextHeading: 'What happens after you send a request',
  next: [
    'Choose the request type that fits. Urgent / Rush tells the team the car cannot wait. Appointment lets you pick a preferred date. Quotation asks for pricing before any service.',
    'If you add your email, you get a copy of the request right away. The copy has two buttons. Urgent alerts the team that you need help now. Quotation or Inquiry asks for pricing first.',
    `You can also email quotes@totalmobileglass.com with your vehicle details and the damaged glass. The team answers during business hours: ${business.opening.dayText}, ${business.opening.timeText}. If you write outside those hours, we reply on the next working day.`,
    'If the team has not replied within 30 minutes to an hour, call 1-504-207-7742. A request is not a confirmed appointment until the team confirms the time and place with you.',
  ],
  business,
};
