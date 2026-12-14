// Drives the stepped request form in a real browser on the Vite dev server.
// Vehicle lookups and the contact endpoint are intercepted, so there is no
// network traffic and no email. Checks the area dropdown, VIN auto-fill,
// year/make/model dropdowns, the typed fallback, and the submitted payload.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { addDays, centralNow, dateOpen } from '../src/content/schedule.js';

let day = addDays(centralNow().date, 2);
while (!dateOpen(day)) day = addDays(day, 1);
let fullDay = addDays(day, 1);
while (!dateOpen(fullDay)) fullDay = addDays(fullDay, 1);
const taken = { [day]: ['0700-1000'], [fullDay]: ['0700-1000', '1000-1300', '1300-1700'] };

process.env.VITE_CONTACT_ENDPOINT = 'http://localhost:3999/api/contact';
const { createServer } = await import('vite');
const vite = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await vite.listen();
const base = `http://127.0.0.1:${vite.httpServer.address().port}`;

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const problems = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (e) => problems.push(e.message));
  let modelsFail = false;
  const sent = [];
  await page.route('**/api/vehicles/models**', (route) => {
    const url = new URL(route.request().url());
    if (modelsFail) return route.fulfill({ status: 502, json: { error: 'down' } });
    const list = { Honda: ['Accord', 'Civic', 'CR-V'], Toyota: ['Camry', 'Tacoma'] }[url.searchParams.get('make')] || [];
    return route.fulfill({ json: { models: list } });
  });
  await page.route('**/api/vehicles/vin/**', (route) =>
    route.request().url().endsWith('1HGCV1F34MA000000')
      ? route.fulfill({
          json: { year: 2021, make: 'Honda', model: 'Accord', bodyClass: 'Sedan/Saloon', cameraFeatures: ['Lane departure warning'] },
        })
      : route.fulfill({ status: 404, json: { error: 'unknown' } }),
  );
  await page.route('**/api/availability**', (route) => route.fulfill({ json: { taken, live: true } }));
  const estimateAsks = [];
  await page.route('**/api/estimate', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    const body = JSON.parse(route.request().postData());
    estimateAsks.push(body);
    return route.fulfill({
      json: {
        estimate: body.damagedParts.includes('windshield')
          ? { lines: [{ label: 'Windshield, OEM-equivalent', low: 26000, high: 34000 }], subtotal: { low: 26000, high: 34000 }, tax: { rate: 9.45, low: 2457, high: 3213 }, total: { low: 28457, high: 37213 } }
          : null,
      },
    });
  });
  await page.route('**/api/contact', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    sent.push(JSON.parse(route.request().postData()));
    return route.fulfill({ json: { accepted: true, copySent: false, id: 'x' } });
  });

  await page.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
  const form = page.locator('form').filter({ has: page.getByLabel('Service needed') });

  // Step 1: service, request type, area dropdown and street address.
  await form.getByLabel('Service needed').selectOption('windshield-replacement');
  await form.locator('input[name="requestType"][value="appointment"]').check();
  const area = form.getByLabel('City or neighborhood');
  assert.ok((await area.locator('optgroup').count()) >= 7, 'Areas are grouped by parish');
  assert.equal(await area.locator('option', { hasText: 'Mid-City, New Orleans' }).count(), 1);
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await form.innerText(), /Choose your city or neighborhood/);
  await area.selectOption('Metairie');
  await form.getByLabel('Street address or ZIP code').fill('123 Veterans Blvd');
  await form.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 2: a VIN fills year, make and model.
  await form.getByLabel('VIN Number').fill('1hgcv1f34ma000000');
  assert.equal(await form.getByLabel('VIN Number').inputValue(), '1HGCV1F34MA000000', 'VIN is upper-cased');
  await page.waitForSelector('text=Found: 2021 Honda Accord');
  assert.match(await form.innerText(), /driver-assist cameras/);
  assert.equal(await form.getByLabel('Year').inputValue(), '2021');
  assert.equal(await form.locator('select[name="vehicleMake"]').inputValue(), 'Honda');
  await page.waitForFunction(() => document.querySelector('select[name="vehicleModel"]')?.value === 'Accord');
  await form.getByLabel('Plate No.').fill('ABC123');

  // Damage picker: the 3D car (tap glass on it) and the list of named glass, then type and size.
  await form.locator('.dmg3d canvas').waitFor();
  const tapGlass = async (part) => {
    const at = await form.locator('.dmg3d').evaluate((box, id) => box.__car.screenPoint(id), part);
    await page.mouse.click(at.x, at.y);
  };
  assert.match(await form.locator('.dmg3d-credit').innerText(), /by TopoSphere, generated with Sloyd, CC BY 4\.0/, 'Model credit shown (CC BY)');
  await form.locator('.dmg-view', { hasText: /^Rear$/ }).click();
  await tapGlass('back_glass');
  assert.equal(await form.getByRole('button', { name: 'Back glass' }).getAttribute('aria-pressed'), 'true', 'Tapping the 3D back glass selects it');
  await tapGlass('back_glass');
  assert.equal(await form.getByRole('button', { name: 'Back glass' }).getAttribute('aria-pressed'), 'false', 'Tapping again clears it');
  await form.locator('.dmg-view:has-text("Front")').click();
  await tapGlass('windshield');
  assert.equal(await form.getByRole('button', { name: 'Windshield', exact: true }).getAttribute('aria-pressed'), 'true');
  await form.getByRole('button', { name: 'Windshield', exact: true }).click();
  await form.getByRole('button', { name: 'Windshield', exact: true }).click();
  await form.getByRole('button', { name: 'Driver front window' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await form.getByRole('button', { name: 'Windshield', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.match(await form.locator('.dmg-summary').innerText(), /Damaged: Windshield, Driver front window/);
  await form.locator('label.dmg-pill:has-text("Crack")').click();
  await form.locator('label.dmg-pill:has-text("Smaller than a dollar bill")').click();
  await form.locator('label.dmg-pill:has-text("Shattered or broken")').click();
  assert.equal(await form.locator('label.dmg-pill:has-text("Smaller than a dollar bill")').count(), 0, 'No size for shattered glass');
  await form.locator('label.dmg-pill:has-text("Crack")').click();
  await form.locator('label.dmg-pill:has-text("Smaller than a dollar bill")').click();

  // Appointment calendar: held windows are disabled, a fully held day can't be picked.
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await form.innerText(), /Choose a day and time window/);
  const showMonth = async (d) => {
    while (!(await form.locator(`[data-day="${d}"]`).count())) await form.getByRole('button', { name: 'Next month' }).click();
  };
  await showMonth(fullDay);
  assert.equal(await form.locator(`[data-day="${fullDay}"]`).getAttribute('aria-disabled'), 'true');
  assert.match(await form.locator(`[data-day="${fullDay}"]`).getAttribute('aria-label'), /fully booked/);
  await showMonth(day);
  await form.locator(`[data-day="${day}"]`).click();
  assert.equal(await form.locator('input[type=radio][value="0700-1000"]').isDisabled(), true, 'Held window is disabled');
  await form.locator('input[type=radio][value="1000-1300"]').check();
  assert.match(await form.innerText(), /Requested: .*midday \(10 AM–1 PM\)/i);

  // A refresh keeps everything, including the step, VIN result and chosen time.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=Step 2 of 4');
  assert.equal(await form.getByLabel('VIN Number').inputValue(), '1HGCV1F34MA000000');
  assert.equal(await form.getByLabel('Plate No.').inputValue(), 'ABC123');
  await page.waitForFunction(() => document.querySelector('select[name="vehicleModel"]')?.value === 'Accord');
  assert.match(await form.innerText(), /driver-assist cameras/);
  assert.equal(await form.locator('input[type=radio][value="1000-1300"]').isChecked(), true);
  await form.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await form.getByLabel('City or neighborhood').inputValue(), 'Metairie');
  assert.equal(await form.getByLabel('Street address or ZIP code').inputValue(), '123 Veterans Blvd');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 3 and 4.
  await form.getByLabel('Full name').fill('Test Customer');
  await form.getByLabel('Phone').fill('5045550100');
  await form.getByLabel('Email address').fill('customer@example.test');
  // "How did you hear about us?": Other needs a detail; Referral asks who.
  await form.locator('select[name="heardFrom"]').selectOption('other');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.locator('text=Tell us where you heard about us.').waitFor();
  assert.match(await form.innerText(), /Step 3 of 4/, 'Stays on the details step');
  await form.locator('select[name="heardFrom"]').selectOption('referral');
  assert.match(await form.innerText(), /Who referred you\?/);
  await form.locator('input[name="heardFromDetail"]').fill('Jane Doe');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  // The estimate from the price book shows on the last step.
  await form.locator('.estimate-box').waitFor();
  assert.match(await form.locator('.estimate-box').innerText(), /Estimated price\s*\$284\.57–\$372\.13/);
  assert.match(await form.locator('.estimate-box').innerText(), /Estimate only/);
  assert.deepEqual(estimateAsks.at(-1), { serviceId: 'windshield-replacement', damagedParts: 'windshield,driver_front', vehicleMake: 'Honda' });
  // Damage photos: a big 3000×2000 photo is shrunk on the device before sending.
  const bigPhoto = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 3000;
    c.height = 2000;
    const x = c.getContext('2d');
    const img = x.createImageData(3000, 2000);
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = (i * 7) % 255;
      img.data[i + 1] = (i * 13) % 255;
      img.data[i + 2] = (i * 3) % 255;
      img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  });
  const bigBuffer = Buffer.from(bigPhoto, 'base64');
  assert.ok(bigBuffer.length > 1_000_000, 'The test photo starts large');
  await form.locator('input[type=file]').setInputFiles({ name: 'crack.png', mimeType: 'image/png', buffer: bigBuffer });
  await form.locator('.photo-thumb').waitFor();
  assert.match(await form.locator('.photo-thumb figcaption').innerText(), /^\d+ KB$/);
  await form.getByRole('button', { name: 'Remove photo 1' }).click();
  assert.equal(await form.locator('.photo-thumb').count(), 0);
  await form.locator('input[type=file]').setInputFiles({ name: 'crack.png', mimeType: 'image/png', buffer: bigBuffer });
  await form.locator('.photo-thumb').waitFor();
  await form.getByRole('button', { name: /Send service request/ }).click();
  await page.waitForSelector('text=Your request was accepted.');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].vehicle, '2021 Honda Accord');
  assert.equal(sent[0].location, '123 Veterans Blvd, Metairie');
  // VIN, plate and camera features are their own fields, never mixed into the message.
  assert.equal(sent[0].vinNumber, '1HGCV1F34MA000000');
  assert.equal(sent[0].plateNumber, 'ABC123');
  assert.match(sent[0].cameraFeatures, /Lane departure warning/);
  assert.doesNotMatch(sent[0].message || '', /VIN|Plate|Camera features/);
  assert.equal(sent[0].preferredDate, day);
  assert.equal(sent[0].preferredWindow, '1000-1300');
  assert.equal(sent[0].heardFrom, 'referral');
  assert.equal(sent[0].damagedParts, 'windshield,driver_front');
  assert.equal(sent[0].damageType, 'crack');
  assert.equal(sent[0].damageSize, 'medium');
  assert.equal(sent[0].photos.length, 1);
  assert.match(sent[0].photos[0], /^data:image\/(webp|jpeg);base64,/);
  const sentBytes = Buffer.from(sent[0].photos[0].split(',')[1], 'base64').length;
  assert.ok(sentBytes <= 160 * 1024, `Photo shrunk to ${Math.round(sentBytes / 1024)} KB`);
  console.log(`  photo: ${Math.round(bigBuffer.length / 1024)} KB PNG → ${Math.round(sentBytes / 1024)} KB sent`);
  assert.equal(sent[0].heardFromDetail, 'Jane Doe');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('tmi-request-draft')), null, 'Draft cleared after sending');
  for (const key of ['vehicleYear', 'vehicleModel', 'vehicleOther', 'area'])
    assert.equal(key in sent[0], false, `${key} stays in the browser`);
  // The make is sent on its own, so the price book can match make-specific prices.
  assert.equal(sent[0].vehicleMake, 'Honda');

  // Without a VIN: dropdowns, then "not listed" and a failed list fall back to typing.
  await page.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
  await form.getByLabel('Service needed').selectOption('windshield-repair');
  await form.locator('input[name="requestType"][value="urgent"]').check();
  await form.getByLabel('City or neighborhood').selectOption('Other place within 40 miles');
  await form.getByLabel('Street address or ZIP code').fill('70301');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.getByLabel('VIN Number').fill('JTDBR32E720000000');
  await form.getByLabel('Plate No.').fill('XYZ9');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await form.innerText(), /Choose your vehicle year, make, and model/);
  await form.getByLabel('Year').selectOption('2019');
  await form.locator('select[name="vehicleMake"]').selectOption('Toyota');
  await page.waitForFunction(() => document.querySelectorAll('select[name="vehicleModel"] option').length > 2);
  await form.locator('select[name="vehicleModel"]').selectOption('other');
  await form.locator('input[name="vehicleOther"]').fill('Camry Hybrid XSE');
  modelsFail = true;
  await form.locator('select[name="vehicleMake"]').selectOption('Honda');
  await page.waitForSelector('text=The model list is unavailable right now');
  await form.locator('input[name="vehicleOther"]').fill('Accord Sport');
  assert.equal(await form.locator('.appt').count(), 0, 'Urgent requests skip the calendar');
  // Quotations skip it too: the customer books after agreeing to the quote.
  await form.getByRole('button', { name: 'Back', exact: true }).click();
  await form.locator('input[name="requestType"][value="quotation"]').check();
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await form.locator('.appt').count(), 0, 'Quotations skip the calendar');
  assert.match(await form.innerText(), /send your quotation breakdown first/);
  await form.getByRole('button', { name: 'Back', exact: true }).click();
  await form.locator('input[name="requestType"][value="urgent"]').check();
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await form.innerText(), /We’ll call you as soon as possible/);
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.getByLabel('Full name').fill('Second Customer');
  await form.getByLabel('Phone').fill('5045550101');
  await form.getByLabel('Email address').fill('second@example.test');
  await form.locator('select[name="heardFrom"]').selectOption('facebook');
  assert.equal(await form.locator('input[name="heardFromDetail"]').count(), 0, 'Facebook needs no detail');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.getByRole('button', { name: /Send service request/ }).click();
  await page.waitForSelector('text=Your request was accepted.');
  assert.equal(sent[1].vehicle, '2019 Honda Accord Sport');
  assert.equal(sent[1].location, '70301', 'Other area sends only the address');
  assert.doesNotMatch(sent[1].message, /Camera features/);
  assert.equal(sent[1].preferredWindow, '');
  assert.equal(sent[1].heardFrom, 'facebook');
  assert.equal(sent[1].heardFromDetail, '');

  // Contact points to booking, quotes and the instant estimate instead of repeating the form.
  await page.goto(`${base}/contact`, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('input[name="requestType"]').count(), 0, 'No request form on Contact');
  assert.deepEqual(
    await page.locator('.contact-action').evaluateAll((els) => els.map((a) => a.getAttribute('href'))),
    ['/book-service#type=appointment', '/book-service#type=quotation', '/instant-quote'],
  );
  await page.locator('.contact-action', { hasText: 'Get an exact quote' }).click();
  await page.waitForURL('**/book-service#type=quotation');
  await page.locator('input[name="requestType"][value="quotation"]:checked').waitFor();

  // "Other / not listed" make (the short form on Home).
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await form.getByLabel('Year').selectOption('2008');
  await form.locator('select[name="vehicleMake"]').selectOption('other');
  assert.equal(await form.locator('select[name="vehicleModel"]').count(), 0);
  assert.ok(await form.getByLabel('Make and model').isVisible());

  // The owner's schedule from admin Settings: Saturdays only, one Evening window.
  {
    const owned = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    let saturday = addDays(centralNow().date, 2);
    while (new Date(`${saturday}T12:00:00Z`).getUTCDay() !== 6) saturday = addDays(saturday, 1);
    const schedule = { windows: [{ name: 'Evening', start: '17:00', end: '19:30' }], days: [6], daysAhead: 30, leadHours: 2, closedDates: [] };
    await owned.route('**/api/availability**', (route) => route.fulfill({ json: { schedule, taken: {}, live: true } }));
    await owned.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
    await owned.evaluate(() => sessionStorage.clear());
    await owned.reload({ waitUntil: 'networkidle' });
    const f = owned.locator('form').filter({ has: owned.getByLabel('Service needed') });
    await f.getByLabel('Service needed').selectOption('windshield-repair');
    await f.locator('input[name="requestType"][value="appointment"]').check();
    await f.getByLabel('City or neighborhood').selectOption('Metairie');
    await f.getByLabel('Street address or ZIP code').fill('1 Test St');
    await f.getByRole('button', { name: 'Next', exact: true }).click();
    assert.match(await f.locator('.appt-legend').innerText(), /Sat, 5 PM to 7:30 PM/);
    const monday = addDays(saturday, 2);
    while (!(await f.locator(`[data-day="${saturday}"]`).count())) await f.getByRole('button', { name: 'Next month' }).click();
    if (await f.locator(`[data-day="${monday}"]`).count())
      assert.equal(await f.locator(`[data-day="${monday}"]`).getAttribute('aria-disabled'), 'true', 'Weekdays are off');
    await f.locator(`[data-day="${saturday}"]`).click();
    assert.equal(await f.locator('.appt-window input[type=radio]').count(), 1);
    await f.locator('input[type=radio][value="1700-1930"]').check();
    assert.match(await f.locator('.appt-summary').innerText(), /evening \(5–7:30 PM\)/);
    await owned.close();
  }

  // Booking from a quotation email: the quote, the calendar, then a held time.
  {
    const qp = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const booked = [];
    const quoteBody = { status: 'open', firstName: 'Quinn', service: 'Windshield Replacement', vehicle: '2022 Toyota RAV4', items: [{ label: 'Windshield replacement', amount: '$389.00' }, { label: 'ADAS calibration', amount: '$150.00' }], total: '$539.00', note: 'Includes mobile visit.' };
    await qp.route('**/api/availability**', (route) => route.fulfill({ json: { taken, live: true } }));
    await qp.route('**/api/quote/book', async (route) => {
      const body = JSON.parse(route.request().postData());
      booked.push(body);
      if (body.window === '0700-1000') return route.fulfill({ status: 409, json: { status: 'taken', error: 'Someone just took that time. Choose another window.' } });
      return route.fulfill({ json: { ...quoteBody, status: 'booked', booked: { date: body.date, window: body.window, text: 'Picked time' } } });
    });
    await qp.route('**/api/quote?t=*', (route) =>
      route.fulfill({ json: new URL(route.request().url()).searchParams.get('t') === 'old' ? { ...quoteBody, status: 'replaced' } : quoteBody }),
    );
    await qp.goto(`${base}/book-appointment?t=good`, { waitUntil: 'networkidle' });
    await qp.waitForSelector('text=Quinn, here’s your quote');
    assert.match(await qp.locator('.quote-table').innerText(), /ADAS calibration\s+\$150\.00[\s\S]*Total\s+\$539\.00/);
    assert.equal(await qp.locator('meta[name="robots"]').getAttribute('content'), 'noindex, follow');
    await qp.getByRole('button', { name: 'Book this time' }).click();
    await qp.waitForSelector('text=Choose a day and a time window first.');
    while (!(await qp.locator(`[data-day="${day}"]`).count())) await qp.getByRole('button', { name: 'Next month' }).click();
    await qp.locator(`[data-day="${day}"]`).click();
    await qp.locator('input[type=radio][value="1300-1700"]').check();
    await qp.getByRole('button', { name: /^Book / }).click();
    await qp.waitForSelector('text=Your time is held');
    assert.deepEqual(booked.at(-1), { t: 'good', date: day, window: '1300-1700' });
    await qp.goto(`${base}/book-appointment?t=old`, { waitUntil: 'networkidle' });
    await qp.waitForSelector('text=We sent you an updated quote.');
    await qp.close();
  }

  // Instant estimate goes to the Omega quoter page.
  {
    const est = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await est.route('**/api/availability**', (route) => route.fulfill({ json: { taken, live: true } }));
    await est.route('https://totalmobile.omegaedi.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Omega quoter</p>' }));
    await est.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
    await est.evaluate(() => sessionStorage.clear());
    await est.reload({ waitUntil: 'networkidle' });
    const ef = est.locator('form').filter({ has: est.getByLabel('Service needed') });
    await ef.getByLabel('Service needed').selectOption('windshield-replacement');
    await ef.locator('input[name="requestType"][value="estimate"]').check();
    assert.equal(await ef.getByLabel('City or neighborhood').isVisible(), false, 'Only service and type for an estimate');
    await ef.getByRole('button', { name: 'Get my instant estimate' }).click();
    await est.waitForURL('**/instant-quote');
    await est.locator('iframe.omega-quoter').waitFor();
    // The short form on Home offers it too.
    await est.goto(`${base}/`, { waitUntil: 'networkidle' });
    const home = est.locator('form').filter({ has: est.getByLabel('Service needed') });
    assert.deepEqual(await home.locator('input[name="requestType"]').evaluateAll((els) => els.map((e) => e.value)), ['appointment', 'urgent', 'quotation', 'estimate']);
    await home.locator('input[name="requestType"][value="estimate"]').check();
    assert.equal(await home.getByLabel('Full name').isVisible(), false, 'Only service and type for an estimate');
    await home.getByRole('button', { name: 'Get my instant estimate' }).click();
    await est.waitForURL('**/instant-quote');
    await est.locator('iframe.omega-quoter').waitFor();
    // Happy with the estimate: book it, with Appointment already chosen.
    await est.getByRole('link', { name: 'Book my appointment' }).click();
    await est.waitForURL('**/book-service#type=appointment');
    await est.locator('input[name="requestType"][value="appointment"]:checked').waitFor();
    await est.close();
  }

  // No 3D (model can't load): the flat drawing shows and the glass list still works.
  {
    const flat = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await flat.route('**/models/sedan.glb', (route) => route.fulfill({ status: 404, body: '' }));
    await flat.route('**/api/availability**', (route) => route.fulfill({ json: { taken: {}, live: true } }));
    await flat.route('**/api/estimate', (route) => route.fulfill({ json: { estimate: null } }));
    await flat.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
    await flat.evaluate(() => sessionStorage.clear());
    await flat.reload({ waitUntil: 'networkidle' });
    const ff = flat.locator('form').filter({ has: flat.getByLabel('Service needed') });
    await ff.getByLabel('Service needed').selectOption('car-window-replacement');
    await ff.locator('input[name="requestType"][value="quotation"]').check();
    await ff.getByLabel('City or neighborhood').selectOption('Metairie');
    await ff.getByLabel('Street address or ZIP code').fill('1 Test St');
    await ff.getByRole('button', { name: 'Next', exact: true }).click();
    await ff.locator('.dmg-car svg').waitFor();
    assert.equal(await ff.locator('.dmg3d').count(), 0, 'Flat drawing instead of 3D');
    await ff.getByRole('button', { name: 'Passenger rear window' }).click();
    assert.match(await ff.locator('.dmg-summary').innerText(), /Passenger rear window/);
    await flat.close();
  }

  assert.equal(problems.length, 0, problems.join('\n'));
} finally {
  await browser.close();
  await vite.close();
}
console.log('Form browser check passed: area dropdown, VIN auto-fill, year/make/model dropdowns, typed fallbacks, appointment calendar, booking schedule settings, heard-about-us question, no calendar for quotations, booking from a quote, compressed photos, 3D damage picker with flat fallback, price estimate, instant estimate to Omega, draft kept on refresh and submitted payload.');
