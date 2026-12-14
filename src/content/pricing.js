// The owner's price book and the estimate shown on the request form. Prices are
// kept in cents. An estimate is only shown when every damaged part (or the
// service itself) has a matching price line; otherwise the customer is told
// the team will send a quote. Always labelled as an estimate.
import { partLabel } from './damage.js';

export const EMPTY_PRICE_BOOK = Object.freeze({ taxRate: 0, mobileFee: 0, rows: [] });
export const PRICE_LIMITS = Object.freeze({ rows: 200, label: 80, make: 40, maxCents: 1_000_000, taxRate: 20, mobileFee: 100_000 });

const cents = (value) => {
  const n = Number(String(value ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

/**
 * Checks the book from the admin page. Prices come in as dollars
 * ({ low, high } per row; taxRate in percent; mobileFee in dollars).
 * Returns { errors, book } with cents.
 */
export function checkPriceBook(raw, serviceIds = []) {
  const errors = [];
  const input = raw && typeof raw === 'object' ? raw : {};
  const taxRate = Number(input.taxRate ?? 0);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > PRICE_LIMITS.taxRate)
    errors.push(`Tax rate must be 0 to ${PRICE_LIMITS.taxRate}%.`);
  const mobileFee = cents(input.mobileFee ?? 0);
  if (!Number.isFinite(mobileFee) || mobileFee < 0 || mobileFee > PRICE_LIMITS.mobileFee)
    errors.push('Enter a mobile fee from $0 to $1,000.');
  const list = Array.isArray(input.rows) ? input.rows : [];
  if (list.length > PRICE_LIMITS.rows) errors.push(`Keep the price book to ${PRICE_LIMITS.rows} lines.`);
  const rows = list.map((row, i) => {
    const n = i + 1;
    const serviceId = String(row?.serviceId ?? '');
    const part = String(row?.part ?? '');
    const make = String(row?.make ?? '').trim().toLowerCase();
    const label = String(row?.label ?? '').replace(/\s+/g, ' ').trim();
    const low = cents(row?.low);
    const high = String(row?.high ?? '').trim() === '' ? low : cents(row?.high);
    if (serviceIds.length && !serviceIds.includes(serviceId)) errors.push(`Line ${n}: choose a service.`);
    if (part && !partLabel(part)) errors.push(`Line ${n}: choose a glass part.`);
    if (make.length > PRICE_LIMITS.make) errors.push(`Line ${n}: keep the make short.`);
    if (!label) errors.push(`Line ${n}: describe the item, like "Windshield, OEM-equivalent".`);
    else if (label.length > PRICE_LIMITS.label) errors.push(`Line ${n}: keep the description to ${PRICE_LIMITS.label} characters.`);
    if (!Number.isFinite(low) || low < 0 || low > PRICE_LIMITS.maxCents) errors.push(`Line ${n}: enter a price.`);
    else if (!Number.isFinite(high) || high < low || high > PRICE_LIMITS.maxCents) errors.push(`Line ${n}: the high price must be at least the low price.`);
    return { serviceId, part, make, label, low, high };
  });
  return { errors, book: { taxRate: Math.round(taxRate * 1000) / 1000, mobileFee, rows } };
}

/**
 * The estimate for a request, or null when the book can't price it.
 * parts: damaged glass ids (may be empty); make: vehicle make.
 */
export function estimateFor(book, { serviceId, parts = [], make = '' }) {
  if (!book || !Array.isArray(book.rows) || !serviceId) return null;
  const want = String(make || '').trim().toLowerCase();
  const targets = parts.length ? parts : [''];
  const lines = [];
  for (const target of targets) {
    let best = null;
    let bestScore = -1;
    for (const row of book.rows) {
      if (row.serviceId !== serviceId) continue;
      if (row.part && row.part !== target) continue;
      if (row.make && row.make !== want) continue;
      // A line for this exact part beats "any part"; a line for this make beats "any make".
      const score = (row.part ? 2 : 0) + (row.make ? 1 : 0);
      if (score > bestScore) {
        best = row;
        bestScore = score;
      }
    }
    if (!best) return null;
    lines.push({ label: target && targets.length > 1 ? `${best.label} (${partLabel(target)})` : best.label, low: best.low, high: best.high });
  }
  if (book.mobileFee) lines.push({ label: 'Mobile service fee', low: book.mobileFee, high: book.mobileFee });
  const subtotal = lines.reduce((s, l) => ({ low: s.low + l.low, high: s.high + l.high }), { low: 0, high: 0 });
  const rate = book.taxRate || 0;
  const tax = { rate, low: Math.round((subtotal.low * rate) / 100), high: Math.round((subtotal.high * rate) / 100) };
  return { lines, subtotal, tax, total: { low: subtotal.low + tax.low, high: subtotal.high + tax.high } };
}

export const dollars = (c) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
export const rangeText = (low, high) => (low === high ? dollars(low) : `${dollars(low)}–${dollars(high)}`);
