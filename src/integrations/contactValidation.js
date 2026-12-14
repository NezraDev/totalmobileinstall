import { currentServiceId, services } from '../content/services.js';
import { DEFAULT_SCHEDULE, findWindow, isRealDate, windowOpen } from '../content/schedule.js';
import { GLASS_SERVICES, checkDamage, readParts } from '../content/damage.js';

export const requestTypes = {
  urgent: 'Request a Service: Urgent / Rush',
  appointment: 'Request a Service: Appointment',
  quotation: 'Request a Quotation',
};

// "How did you hear about us?" (optional). Referral and Other take a detail.
export const heardFromOptions = {
  website: 'Website or Google search',
  facebook: 'Facebook page',
  referral: 'Referral',
  other: 'Other',
};
export const heardFromNeedsDetail = (value) => value === 'referral' || value === 'other';
/** "Referral: Jane Doe", "Facebook page", or '' when not answered. */
export function heardText(value, detail) {
  const name = heardFromOptions[value];
  if (!name) return '';
  return heardFromNeedsDetail(value) && detail ? `${name}: ${detail}` : name;
}

export const limits = {
  requestType: 20,
  fullName: 100,
  phone: 30,
  email: 254,
  serviceId: 80,
  vehicle: 160,
  location: 200,
  preferredDate: 10,
  preferredWindow: 12,
  message: 3000,
  heardFrom: 20,
  heardFromDetail: 120,
  // Which glass is damaged (car diagram): comma-separated part ids, type and size.
  damagedParts: 200,
  damageType: 20,
  damageSize: 20,
  // The make on its own, for matching the owner's price book.
  vehicleMake: 60,
  // Kept apart from the message so the team sees them clearly.
  vinNumber: 17,
  plateNumber: 12,
  cameraFeatures: 200,
  website: 200,
};

export function normalizedPayload(payload = {}) {
  const values = Object.fromEntries(
    Object.keys(limits).map((key) => [key, String(payload[key] ?? '').trim()]),
  );
  // A page loaded before the service rename can still submit an old ID.
  values.serviceId = currentServiceId(values.serviceId);
  values.vinNumber = values.vinNumber.toUpperCase().replace(/\s+/g, '');
  values.plateNumber = values.plateNumber.toUpperCase();
  // Urgent requests are handled as soon as possible and quotations are booked
  // after the customer agrees to the quote, so neither holds a calendar time.
  if (values.requestType === 'urgent' || values.requestType === 'quotation') {
    values.preferredDate = '';
    values.preferredWindow = '';
  }
  // Damage details only apply to glass services; a size only to chips and cracks.
  if (!GLASS_SERVICES.includes(values.serviceId)) {
    values.damagedParts = '';
    values.damageType = '';
    values.damageSize = '';
  } else {
    values.damagedParts = readParts(values.damagedParts).join(',');
    if (values.damageType === 'shattered') values.damageSize = '';
  }
  return values;
}

/** Returns a field-name -> readable error object. Endpoint validation remains required. */
export function validateContactRequest(payload, now = Date.now(), schedule = DEFAULT_SCHEDULE) {
  const values = normalizedPayload(payload);
  const errors = {};
  const selectedService = services.find(
    (service) => service.id === values.serviceId,
  );
  if (!values.fullName) errors.fullName = 'Enter your full name.';
  if (!values.phone || values.phone.replace(/\D/g, '').length < 10)
    errors.phone = 'Enter a phone number with at least 10 digits.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
    errors.email = 'Enter a valid email address.';
  if (!values.serviceId) errors.serviceId = 'Choose the service you need.';
  if (values.serviceId && !selectedService)
    errors.serviceId = 'Choose a valid service.';
  if (selectedService?.unavailable)
    errors.serviceId = `${selectedService.name} is not available as of now. Choose another service.`;
  if (!Object.hasOwn(requestTypes, values.requestType))
    errors.requestType = 'Choose the type of request.';
  if (!values.vehicle)
    errors.vehicle = 'Enter your vehicle year, make, and model.';
  if (!values.location)
    errors.location = 'Enter the service address or ZIP code.';
  if (values.preferredDate && !isRealDate(values.preferredDate))
    errors.preferredDate = 'Choose a valid preferred date.';
  // Appointments need a day and a time window; a window always needs its day.
  if (values.preferredWindow && !findWindow(values.preferredWindow, schedule))
    errors.preferredWindow = 'Choose a listed time window.';
  else if (values.requestType === 'appointment' && (!values.preferredDate || !values.preferredWindow))
    errors.preferredWindow = 'Choose a day and time window for your appointment.';
  else if (values.preferredWindow && !values.preferredDate)
    errors.preferredWindow = 'Choose a day for this time window.';
  else if (
    values.preferredWindow &&
    !errors.preferredDate &&
    !windowOpen(values.preferredDate, values.preferredWindow, now, schedule)
  )
    errors.preferredWindow = 'That time is no longer available. Choose another.';
  if (values.heardFrom && !Object.hasOwn(heardFromOptions, values.heardFrom))
    errors.heardFrom = 'Choose one of the listed options.';
  else if (values.heardFrom === 'other' && !values.heardFromDetail)
    errors.heardFromDetail = 'Tell us where you heard about us.';
  Object.assign(errors, checkDamage(values));
  for (const [key, maximum] of Object.entries(limits)) {
    if (values[key].length > maximum)
      errors[key] = `Keep this field to ${maximum} characters or fewer.`;
  }
  return errors;
}
