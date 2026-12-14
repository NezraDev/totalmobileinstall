// Which glass is damaged, for the request form's car diagram, validation,
// emails and admin. Front of the car is at the top; the driver's side is on
// the left (US vehicles).
export const GLASS_PARTS = [
  { id: 'windshield', label: 'Windshield' },
  { id: 'back_glass', label: 'Back glass' },
  { id: 'driver_front', label: 'Driver front window' },
  { id: 'driver_rear', label: 'Driver rear window' },
  { id: 'passenger_front', label: 'Passenger front window' },
  { id: 'passenger_rear', label: 'Passenger rear window' },
  { id: 'driver_quarter', label: 'Driver quarter glass' },
  { id: 'passenger_quarter', label: 'Passenger quarter glass' },
  { id: 'sunroof', label: 'Sunroof' },
  { id: 'driver_mirror', label: 'Driver mirror' },
  { id: 'passenger_mirror', label: 'Passenger mirror' },
];
export const DAMAGE_TYPES = [
  { id: 'chip', label: 'Chip' },
  { id: 'crack', label: 'Crack' },
  { id: 'shattered', label: 'Shattered or broken' },
];
export const DAMAGE_SIZES = [
  { id: 'small', label: 'Smaller than a quarter' },
  { id: 'medium', label: 'Smaller than a dollar bill' },
  { id: 'large', label: 'Larger than a dollar bill' },
];
/** Services where the customer is asked which glass is damaged. */
export const GLASS_SERVICES = ['windshield-repair', 'windshield-replacement', 'car-window-replacement'];

const labelOf = (list, id) => list.find((x) => x.id === id)?.label || '';
export const partLabel = (id) => labelOf(GLASS_PARTS, id);

/** "windshield,driver_front" -> ['windshield', 'driver_front'] (known parts, no repeats). */
export function readParts(value) {
  const ids = String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(ids)];
}

/** Errors for the damage fields, or {}. All three are optional. */
export function checkDamage({ damagedParts, damageType, damageSize }) {
  const errors = {};
  const parts = readParts(damagedParts);
  if (parts.some((id) => !partLabel(id))) errors.damagedParts = 'Choose the damaged glass on the diagram.';
  if (damageType && !labelOf(DAMAGE_TYPES, damageType)) errors.damageType = 'Choose chip, crack, or shattered.';
  if (damageSize && !labelOf(DAMAGE_SIZES, damageSize)) errors.damageSize = 'Choose a size.';
  return errors;
}

/** "Windshield, Driver front window · Crack · Smaller than a dollar bill", or ''. */
export function damageText({ damagedParts, damageType, damageSize }) {
  const parts = (Array.isArray(damagedParts) ? damagedParts : readParts(damagedParts)).map(partLabel).filter(Boolean);
  const type = labelOf(DAMAGE_TYPES, damageType);
  const size = type && damageType !== 'shattered' ? labelOf(DAMAGE_SIZES, damageSize) : '';
  return [parts.join(', '), type, size].filter(Boolean).join(' · ');
}
