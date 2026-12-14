// The owner's price book (admin Settings), saved in site_settings (key
// "price_book"). Rules and the estimate itself live in src/content/pricing.js.
import { EMPTY_PRICE_BOOK } from '../src/content/pricing.js';

const KEY = 'price_book';

export async function loadPriceBook(db) {
  if (!db) return EMPTY_PRICE_BOOK;
  try {
    const [row] = await db.select('site_settings', { key: `eq.${KEY}` }, { limit: 1 });
    return row?.value && Array.isArray(row.value.rows) ? row.value : EMPTY_PRICE_BOOK;
  } catch (error) {
    console.error('[pricing] Could not read the price book', { errorType: error?.name || 'unknown' });
    return EMPTY_PRICE_BOOK;
  }
}

export async function savePriceBook(db, book, userId) {
  await db.insert(
    'site_settings',
    { key: KEY, value: book, updated_at: new Date().toISOString(), updated_by: userId || null },
    { upsertOn: 'key' },
  );
}
