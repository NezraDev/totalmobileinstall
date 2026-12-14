// Vehicle choices for the request form. Makes are the common US passenger and
// light commercial brands; anything else uses "Other / not listed". Models come
// from NHTSA vPIC through /api/vehicles (server/vehicles.mjs).

export const vehicleMakes = [
  'Acura',
  'Alfa Romeo',
  'Audi',
  'BMW',
  'Buick',
  'Cadillac',
  'Chevrolet',
  'Chrysler',
  'Dodge',
  'Fiat',
  'Ford',
  'Freightliner',
  'Genesis',
  'GMC',
  'Honda',
  'Hyundai',
  'Infiniti',
  'Isuzu',
  'Jaguar',
  'Jeep',
  'Kia',
  'Land Rover',
  'Lexus',
  'Lincoln',
  'Mazda',
  'Mercedes-Benz',
  'Mini',
  'Mitsubishi',
  'Nissan',
  'Polestar',
  'Porsche',
  'Ram',
  'Rivian',
  'Subaru',
  'Tesla',
  'Toyota',
  'Volkswagen',
  'Volvo',
];

export const OTHER_MAKE = 'other';
export const FIRST_YEAR = 1990;

/** Model years newest first: next year down to 1990. */
export function vehicleYears(now = new Date()) {
  const newest = now.getFullYear() + 1;
  return Array.from({ length: newest - FIRST_YEAR + 1 }, (_, i) => newest - i);
}

export const isVin = (vin) => /^[A-HJ-NPR-Z0-9]{17}$/.test(vin);

/** "HONDA" -> "Honda", matched to our spelling when the make is in the list. */
export function displayMake(name) {
  const known = vehicleMakes.find((m) => m.toLowerCase() === String(name).toLowerCase());
  if (known) return known;
  return String(name)
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_, gap, ch) => gap + ch.toUpperCase());
}
