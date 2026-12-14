export const formCopy = {
  stepLabels: ['Damage', 'Contact', 'Vehicle'],
  stepTitles: ['What service do you need?', 'How can we reach you?', 'What do you drive?'],
  damageTitle: 'Tell us about the damage',
  serviceStepLabel: 'Service',
  stepStatus: (step, total) => `Step ${step} of ${total}`,
  extrasTitle: 'Add details (optional)',
  extrasHint: 'Plate, photos or a message. Helps us quote faster.',
  vinTopLabel: 'Have your VIN? We’ll fill in the rest',
  vinOr: 'Or choose your vehicle',
  callLine: 'Call Our Team',
  altTitle: 'Want a price right now?',
  altQuote: 'Instant Quote',
  next: 'Next',
  back: 'Back',
  title: 'Get your quote in about a minute.',
  description: 'Three short steps. We send your quote, then you pick a day and time.',
  emailFallbackTitle: 'Online requests are not available yet',
  emailFallbackDescription: 'Please call or email us to request service.',
  labels: {
    fullName: 'Full name',
    phone: 'Phone',
    email: 'Email address',
    serviceId: 'Service needed',
    requestType: 'Type of request',
    vehicle: 'Vehicle year, make, and model',
    vehicleYear: 'Year',
    vehicleMake: 'Make',
    vehicleModel: 'Model',
    vehicleOtherMake: 'Make and model',
    vehicleOtherModel: 'Type your model',
    vinNumber: 'VIN Number',
    plateNumber: 'Plate No.',
    area: 'City or neighborhood',
    location: 'Street address or ZIP code',
    preferredDate: 'Preferred date (optional)',
    preferredWindow: 'Preferred day and time',
    message: 'Anything else we should know? (optional)',
    heardFrom: 'How did you hear about us?',
    photos: 'Photos of the damage',
    damagedParts: 'Where is your damaged glass?',
    heardFromOther: 'Please specify',
    heardFromReferral: 'Who referred you?',
    website: 'Website',
  },
  selectService: 'Select a service',
  notAvailable: 'Not available as of now',
  vehicleHint: 'For example: 2022 Toyota Camry',
  vinHint:
    'Enter all 17 characters and we’ll fill in the rest. It’s on your registration or the driver-side dashboard.',
  selectYear: 'Select year',
  selectMake: 'Select make',
  selectModel: 'Select model',
  loadingModels: 'Loading models…',
  otherMake: 'Other / not listed',
  otherModel: 'Not listed, I’ll type it',
  otherModelHint: 'For example: Accord Hybrid',
  otherMakeHint: 'For example: Saab 9-3',
  modelsUnavailable:
    'The model list is unavailable right now. Type your model instead.',
  vinChecking: 'Checking your VIN…',
  vinFound: (v) =>
    `Found: ${[v.year, v.make, v.model].filter(Boolean).join(' ')}. Check the details below.`,
  vinCamera:
    'This vehicle has driver-assist cameras. A windshield replacement may need ADAS calibration, and we’ll confirm it with you.',
  vinUnknown:
    'We couldn’t read this VIN. Check it, or choose your vehicle below.',
  vinFailed: 'VIN lookup is unavailable right now. Choose your vehicle below.',
  selectArea: 'Select city or neighborhood',
  otherArea: 'Other place within 40 miles',
  areaHint: 'For mobile service within 40 miles of New Orleans',
  plateHint: 'Include the state if known, for example: ABC123 (LA).',
  locationHint: 'House number and street, or your ZIP code.',
  scheduleHint:
    'Pick a day, then a time window. We hold it for you and call to confirm. Times are New Orleans time.',
  quotationNote:
    'No need to pick a time yet. We’ll send your quotation breakdown first; if you’re happy with it, you can book your appointment from there.',
  // Request types as shown on the form (emails and admin keep the longer names).
  typeLabels: {
    appointment: 'Book a time',
    urgent: 'Urgent: call me back fast',
    quotation: 'Get an exact quote',
    estimate: 'Instant Quote: see your price now',
  },
  estimateGo: 'Instant Quote',
  estimateHint:
    'You’ll go to our instant quote tool to enter your vehicle and see a price. To book or get an exact quote from our team, choose another option.',
  instantQuoteLink: 'Want a price right now? Instant Quote.',
  urgentNote:
    'Urgent requests skip the calendar. We’ll call you as soon as possible to arrange the visit.',
  heardFromPlaceholder: 'Choose one',
  photoHint:
    'Up to 4 photos help us quote accurately. We shrink them on your device first, so they send quickly and use little data.',
  photoAdd: 'Add photos',
  estimateNote:
    'Estimate only, based on your vehicle and the damage you chose. Our team confirms the exact price before any work.',
  photoMore: 'Add another',
  photoBusy: 'Preparing…',
  photoTooMany: 'You can add up to 4 photos. We kept the first ones.',
  heardFromOtherPlaceholder: 'For example: a flyer, a friend, Instagram',
  heardFromReferralPlaceholder: 'Their name, so we can thank them',
  slotTaken: 'Someone just requested that time. Choose another window.',
  slotChanged: 'Our available times have changed. Choose a time window again.',
  dateHint:
    'Requested date only. Times are confirmed by the team in Central Time.',
  required: 'Fields marked * are required.',
  submit: 'Send quote request',
  submitting: 'Sending your request…',
  privacy:
    'Your details are used to respond to this inquiry. Please call if you would prefer to discuss your request by phone.',
  successTitle: 'Your request was accepted.',
  success:
    'Our team will send your quote. Once you’re happy with the price, you book your day and time from the quote email.',
  copySent: (email) => `We also emailed a copy of your request to ${email}.`,
  retry: 'Start another request',
  error:
    'We could not send your request. Your details are still here. Please try again or call our team.',
  validationSummary: 'Please check the highlighted fields.',
  privacyLabel: 'Privacy Policy',
  dateError: 'Choose today or a future date.',
};
export const mapCopy = {
  title: 'Based in New Orleans.',
  loading: 'Loading location map…',
  unavailable: 'Our service area',
  fallback: 'Call us if you need help confirming your service location.',
  error:
    'The interactive map is unavailable. Call us to confirm your service location.',
  attribution: '\u00a9 CARTO \u00b7 \u00a9 OpenStreetMap contributors',
};
export const transformationCopy = {
  title: 'A clearer view of the difference.',
  description:
    'The same vehicle, before and after our work. Real projects from the Total Mobile Install team.',
  before: 'Before',
  after: 'After',
  next: 'Next transformation',
  previous: 'Previous transformation',
  nextLabel: 'Next result',
  previousLabel: 'Previous result',
  navigationHint: 'Use the buttons to see more before-and-after photos.',
  viewGallery: 'See more transformations',
  angleNote:
    'Each pair shows the same vehicle before and after. Camera angles may vary.',
};
export const ctaCopy = {
  title: 'Your next clear view starts here.',
  description:
    'Request mobile service at your home or workplace. We’ll help you choose the right option for your vehicle.',
  action: 'Book Mobile Service',
  call: 'Call 1-504-207-7742',
};
