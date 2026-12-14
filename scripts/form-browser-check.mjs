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
  const leadsSent = [];
  await page.route('**/api/lead', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    leadsSent.push(JSON.parse(route.request().postData()));
    return route.fulfill({ json: { ok: true, id: 'lead-1', key: 'lead-key-1' } });
  });
  await page.route('**/api/contact', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
    sent.push(JSON.parse(route.request().postData()));
    return route.fulfill({ json: { accepted: true, copySent: false, id: 'x' } });
  });

  await page.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
  const form = page.locator('form').filter({ has: page.getByLabel('Service needed') });

  // Step 1 of 3: service and request type only.
  assert.match(await form.innerText(), /Step 1 of 3/);
  await form.getByLabel('Service needed').selectOption('windshield-replacement');
  assert.equal(await form.locator('input[name="requestType"]').count(), 0, 'No request-type question: the form books an appointment');
  assert.match(await form.innerText(), /Tell us about the damage/);
  // Glass jobs must say where the damage is: big picture cards, like the step's title asks.
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.locator('text=Choose where your damaged glass is.').waitFor();
  assert.match(await form.innerText(), /Step 1 of 3/, 'Stays on the damage step');
  // Picture cards of a modern car (public-domain CC0 model: no credit line).
  assert.equal(await form.locator('.dmg-area img').count(), 4, 'Four car photos');
  // Nothing pops in: the damage questions below stay put whatever is tapped.
  const typeTop = () => form.locator('.dmg-choice legend').first().evaluate((e) => Math.round(e.getBoundingClientRect().top + scrollY));
  const before = await typeTop();
  // Rear marks the back glass; tapping again clears it.
  await form.getByRole('button', { name: 'Rear', exact: true }).click();
  assert.equal(await form.getByRole('button', { name: 'Rear', exact: true }).getAttribute('aria-pressed'), 'true', 'Rear card marks the back glass');
  await form.getByRole('button', { name: 'Rear', exact: true }).click();
  assert.equal(await form.getByRole('button', { name: 'Rear', exact: true }).getAttribute('aria-pressed'), 'false', 'Tapping again clears it');
  // Front marks the windshield.
  await form.getByRole('button', { name: 'Front', exact: true }).click();
  assert.equal(await form.getByRole('button', { name: 'Front', exact: true }).getAttribute('aria-pressed'), 'true');
  // A side card swaps the cards for that side's glass, in the same box (keyboard works too).
  await form.getByRole('button', { name: /^Driver side/ }).click();
  assert.equal(await form.getByRole('button', { name: 'Passenger front window' }).count(), 0, 'Only driver-side glass shown');
  assert.ok(Math.abs((await typeTop()) - before) <= 4, 'The page below does not jump');
  await form.getByRole('button', { name: 'Driver front window' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await form.getByRole('button', { name: 'Driver front window' }).getAttribute('aria-pressed'), 'true');
  await form.getByRole('button', { name: 'Done' }).click();
  assert.match(await form.getByRole('button', { name: /^Driver side/ }).innerText(), /1 selected/, 'The side card shows its count');
  assert.ok(Math.abs((await typeTop()) - before) <= 4, 'Still no jump after Done');
  // Size waits for chip or crack, but is always on screen.
  assert.equal(await form.locator('input[name$="-size"]').first().isDisabled(), true);
  await form.locator('label.dmg-pill:has-text("Crack")').click();
  await form.locator('label.dmg-pill:has-text("Smaller than a dollar bill")').click();
  await form.locator('label.dmg-pill:has-text("Shattered or broken")').click();
  assert.equal(await form.locator('input[name$="-size"]').first().isDisabled(), true, 'No size for shattered glass');
  await form.locator('label.dmg-pill:has-text("Crack")').click();
  await form.locator('label.dmg-pill:has-text("Smaller than a dollar bill")').click();

  await form.getByRole('button', { name: 'Next', exact: true }).click();

  // Step 2 of 3: contact first, so the team can call back if the customer leaves.
  assert.match(await form.innerText(), /Step 2 of 3/);
  const area = form.getByLabel('City or neighborhood');
  assert.ok((await area.locator('optgroup').count()) >= 7, 'Areas are grouped by parish');
  assert.equal(await area.locator('option', { hasText: 'Mid-City, New Orleans' }).count(), 1);
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await form.innerText(), /Choose your city or neighborhood/);
  assert.equal(leadsSent.length, 0, 'No lead until the contact step is valid');
  await form.getByLabel('Full name').fill('Test Customer');
  await form.getByLabel('Phone').fill('5045550100');
  await form.getByLabel('Email address').fill('customer@example.test');
  await area.selectOption('Metairie');
  await form.getByLabel('Street address or ZIP code').fill('123 Veterans Blvd');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  for (let i = 0; i < 50 && !leadsSent.length; i += 1) await page.waitForTimeout(100);
  assert.deepEqual(
    { name: leadsSent[0].fullName, phone: leadsSent[0].phone, area: leadsSent[0].area, service: leadsSent[0].serviceId },
    { name: 'Test Customer', phone: '5045550100', area: 'Metairie', service: 'windshield-replacement' },
    'Lead saved after the contact step',
  );

  // Step 3 of 3: the vehicle. The extras (VIN, plate, photos, message) are folded away.
  assert.match(await form.innerText(), /Step 3 of 3/);
  assert.equal(await form.locator('.appt').isVisible(), false, 'No calendar on the vehicle step');
  // VIN sits on top of the vehicle step (it fills the rest); the extras stay folded.
  const vinBox = await form.locator('.vin-top').boundingBox();
  const yearBox = await form.getByLabel('Year').boundingBox();
  assert.ok(vinBox.y < yearBox.y, 'VIN comes before year, make and model');
  assert.equal(await form.getByLabel('Plate No.').isVisible(), false, 'Plate is an optional extra, folded away');
  await form.getByRole('button', { name: /Add details \(optional\)/ }).click();
  assert.equal(await form.getByRole('button', { name: /Add details \(optional\)/ }).getAttribute('aria-expanded'), 'true');

  // A VIN fills year, make and model.
  await form.getByLabel(/VIN/).fill('1hgcv1f34ma000000');
  assert.equal(await form.getByLabel(/VIN/).inputValue(), '1HGCV1F34MA000000', 'VIN is upper-cased');
  await page.waitForSelector('text=Found: 2021 Honda Accord');
  assert.match(await form.innerText(), /driver-assist cameras/);
  assert.equal(await form.getByLabel('Year').inputValue(), '2021');
  assert.equal(await form.locator('select[name="vehicleMake"]').inputValue(), 'Honda');
  await page.waitForFunction(() => document.querySelector('select[name="vehicleModel"]')?.value === 'Accord');
  await form.getByLabel('Plate No.').fill('ABC123');
  // "How did you hear about us?": Other needs a detail; Referral asks who.
  await form.locator('select[name="heardFrom"]').selectOption('other');
  await form.getByRole('button', { name: /Send quote request/ }).click();
  await form.locator('text=Tell us where you heard about us.').waitFor();
  assert.match(await form.innerText(), /Step 3 of 3/, 'Stays on the vehicle step');
  await form.locator('select[name="heardFrom"]').selectOption('referral');
  assert.match(await form.innerText(), /Who referred you\?/);
  await form.locator('input[name="heardFromDetail"]').fill('Jane Doe');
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

  // A quote request: no day or time here; that is booked later from the quote email.
  assert.equal(await form.locator('.appt').isVisible(), false, 'No calendar: the time is booked from the quote email');
  assert.match(await form.locator('.form-alt').innerText(), /Want a price right now\?/);
  assert.equal(await form.locator('.form-alt a[href="/instant-quote"]').count(), 1);
  assert.equal(await form.locator('.form-alt a[href^="tel:"]').count(), 1);
  assert.equal(await form.locator('.form-alt .button').count(), 0, 'Links, not buttons: Send is the only red button');

  // A refresh keeps everything, including the step.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=Step 3 of 3');
  assert.equal(await form.getByLabel(/VIN/).inputValue(), '1HGCV1F34MA000000');
  assert.equal(await form.getByLabel('Plate No.').inputValue(), 'ABC123');
  await page.waitForFunction(() => document.querySelector('select[name="vehicleModel"]')?.value === 'Accord');
  assert.match(await form.innerText(), /driver-assist cameras/);
  await form.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await form.getByLabel('City or neighborhood').inputValue(), 'Metairie');
  assert.equal(await form.getByLabel('Street address or ZIP code').inputValue(), '123 Veterans Blvd');
  assert.equal(await form.getByLabel('Full name').inputValue(), 'Test Customer');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  for (let i = 0; i < 50 && leadsSent.length < 2; i += 1) await page.waitForTimeout(100);
  assert.equal(leadsSent.length, 2, 'Going through the contact step again updates the lead');
  assert.equal(leadsSent.at(-1).id, 'lead-1', 'The same lead is updated, not duplicated');
  // The photo was not kept across the refresh: add it again.
  if (!(await form.locator('.photo-thumb').count())) {
    if (!(await form.locator('input[type=file]').isVisible())) await form.getByRole('button', { name: /Add details \(optional\)/ }).click();
    await form.locator('input[type=file]').setInputFiles({ name: 'crack.png', mimeType: 'image/png', buffer: bigBuffer });
    await form.locator('.photo-thumb').waitFor();
  }
  // The estimate from the price book shows on the last step.
  await form.locator('.estimate-box').waitFor();
  assert.match(await form.locator('.estimate-box').innerText(), /Estimated price\s*\$284\.57–\$372\.13/);
  assert.match(await form.locator('.estimate-box').innerText(), /Estimate only/);
  assert.deepEqual(estimateAsks.at(-1), { serviceId: 'windshield-replacement', damagedParts: 'windshield,driver_front', vehicleMake: 'Honda' });
  await form.getByRole('button', { name: /Send quote request/ }).click();
  await page.waitForSelector('text=Your request was accepted.');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].vehicle, '2021 Honda Accord');
  assert.equal(sent[0].location, '123 Veterans Blvd, Metairie');
  // VIN, plate and camera features are their own fields, never mixed into the message.
  assert.equal(sent[0].vinNumber, '1HGCV1F34MA000000');
  assert.equal(sent[0].plateNumber, 'ABC123');
  assert.match(sent[0].cameraFeatures, /Lane departure warning/);
  assert.doesNotMatch(sent[0].message || '', /VIN|Plate|Camera features/);
  assert.equal(sent[0].requestType, 'quotation', 'The form asks for a quote');
  assert.equal(sent[0].preferredDate, '');
  assert.equal(sent[0].preferredWindow, '');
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
  assert.deepEqual(sent[0].lead, { id: 'lead-1', key: 'lead-key-1' }, 'The sent request completes its lead');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('tmi-request-draft')), null, 'Draft cleared after sending');
  for (const key of ['vehicleYear', 'vehicleModel', 'vehicleOther', 'area'])
    assert.equal(key in sent[0], false, `${key} stays in the browser`);
  // The make is sent on its own, so the price book can match make-specific prices.
  assert.equal(sent[0].vehicleMake, 'Honda');

  // Without a VIN: dropdowns, then "not listed" and a failed list fall back to typing.
  await page.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
  await form.getByLabel('Service needed').selectOption('windshield-repair');
  await form.getByRole('button', { name: 'Front', exact: true }).click();
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.getByLabel('Full name').fill('Second Customer');
  await form.getByLabel('Phone').fill('5045550101');
  await form.getByLabel('Email address').fill('second@example.test');
  await form.getByLabel('City or neighborhood').selectOption('Other place within 40 miles');
  await form.getByLabel('Street address or ZIP code').fill('70301');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  // VIN and plate are optional now: only year, make and model are asked.
  await form.getByRole('button', { name: /Send quote request/ }).click();
  assert.match(await form.innerText(), /Choose your vehicle year, make, and model/);
  assert.doesNotMatch(await form.innerText(), /Enter the VIN|Enter the plate/i, 'VIN and plate are not required');
  await form.getByLabel('Year').selectOption('2019');
  await form.locator('select[name="vehicleMake"]').selectOption('Toyota');
  await page.waitForFunction(() => document.querySelectorAll('select[name="vehicleModel"] option').length > 2);
  await form.locator('select[name="vehicleModel"]').selectOption('other');
  await form.locator('input[name="vehicleOther"]').fill('Camry Hybrid XSE');
  modelsFail = true;
  await form.locator('select[name="vehicleMake"]').selectOption('Honda');
  await page.waitForSelector('text=The model list is unavailable right now');
  await form.locator('input[name="vehicleOther"]').fill('Accord Sport');
  await form.getByRole('button', { name: /Add details \(optional\)/ }).click();
  await form.getByLabel(/VIN/).fill('JTDBR32E720000000');
  await form.getByLabel('Plate No.').fill('XYZ9');
  await form.locator('select[name="heardFrom"]').selectOption('facebook');
  assert.equal(await form.locator('input[name="heardFromDetail"]').count(), 0, 'Facebook needs no detail');
  await form.getByRole('button', { name: /Send quote request/ }).click();
  await page.waitForSelector('text=Your request was accepted.');
  assert.equal(sent[1].vehicle, '2019 Honda Accord Sport');
  assert.equal(sent[1].location, '70301', 'Other area sends only the address');
  assert.doesNotMatch(sent[1].message, /Camera features/);
  assert.equal(sent[1].requestType, 'quotation');
  assert.equal(sent[1].preferredWindow, '');
  assert.equal(sent[1].heardFrom, 'facebook');
  assert.equal(sent[1].heardFromDetail, '');

  // Contact points to booking, quotes and the instant estimate instead of repeating the form.
  await page.goto(`${base}/contact`, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('input[name="requestType"]').count(), 0, 'No request form on Contact');
  assert.deepEqual(
    await page.locator('.contact-action').evaluateAll((els) => els.map((a) => a.getAttribute('href'))),
    ['/book-service', '/instant-quote'],
  );

  // The form on Home has the same 3 steps; "Other / not listed" make on its vehicle step.
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  // Start fresh: a kept draft would reopen the form at its saved step.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  assert.match(await form.innerText(), /Step 1 of 3/, 'Home form is stepped too');
  await form.getByLabel('Service needed').selectOption('windshield-repair');
  await form.getByRole('button', { name: 'Front', exact: true }).click();
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  await form.getByLabel('Full name').fill('Home Customer');
  await form.getByLabel('Phone').fill('5045550105');
  await form.getByLabel('Email address').fill('home@example.test');
  await form.getByLabel('City or neighborhood').selectOption('Metairie');
  await form.getByLabel('Street address or ZIP code').fill('1 Home St');
  await form.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await form.innerText(), /Step 3 of 3/);
  await form.getByLabel('Year').selectOption('2008');
  await form.locator('select[name="vehicleMake"]').selectOption('other');
  assert.equal(await form.locator('select[name="vehicleModel"]').count(), 0);
  assert.ok(await form.getByLabel('Make and model').isVisible());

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
    await ef.getByRole('button', { name: 'Front', exact: true }).click();
    await ef.getByRole('button', { name: 'Next', exact: true }).click();
    await ef.getByLabel('Full name').fill('Quote Customer');
    await ef.getByLabel('Phone').fill('5045550104');
    await ef.getByLabel('City or neighborhood').selectOption('Metairie');
    await ef.getByLabel('Email address').fill('quote@example.test');
    await ef.getByLabel('Street address or ZIP code').fill('1 Test St');
    await ef.getByRole('button', { name: 'Next', exact: true }).click();
    await ef.getByLabel('Year').selectOption('2019');
    await ef.locator('select[name="vehicleMake"]').selectOption('other');
    await ef.locator('input[name="vehicleOther"]').fill('Test Car');
    await ef.locator('.form-alt').getByRole('link', { name: 'Instant Quote' }).click();
    await est.waitForURL('**/instant-quote');
    await est.locator('iframe.omega-quoter').waitFor();
    // Happy with the estimate: ask for the exact quote.
    await est.getByRole('link', { name: 'Request my exact quote' }).click();
    await est.waitForURL('**/book-service');
    await est.getByLabel('Service needed').waitFor();
    await est.close();
  }

  // Phones: stacked picture cards, a side's glass in the same box, then all glass.
  {
    const flat = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await flat.route('**/api/availability**', (route) => route.fulfill({ json: { taken: {}, live: true } }));
    await flat.route('**/api/estimate', (route) => route.fulfill({ json: { estimate: null } }));
    await flat.goto(`${base}/book-service`, { waitUntil: 'networkidle' });
    await flat.evaluate(() => sessionStorage.clear());
    await flat.reload({ waitUntil: 'networkidle' });
    const ff = flat.locator('form').filter({ has: flat.getByLabel('Service needed') });
    await ff.getByLabel('Service needed').selectOption('car-window-replacement');
    // Step 1 on a phone: stacked picture cards. Front marks the windshield, a side shows only its glass.
    await ff.getByRole('button', { name: 'Front', exact: true }).click();
    assert.equal(await ff.getByRole('button', { name: 'Front', exact: true }).getAttribute('aria-pressed'), 'true', 'Front card marks the windshield');
    await ff.getByRole('button', { name: /^Passenger side/ }).click();
    assert.equal(await ff.getByRole('button', { name: 'Driver front window' }).count(), 0, 'Only passenger glass shown');
    await ff.getByRole('button', { name: 'Passenger rear window' }).click();
    await ff.getByRole('button', { name: 'Done' }).click();
    // "See all glass" lists every piece in the same box.
    await ff.getByRole('button', { name: /See all glass/ }).click();
    assert.equal(await ff.locator('.dmg-panel-list button').count(), 11, 'All glass listed');
    await ff.getByRole('button', { name: 'Done' }).click();
    // The cards are stacked one per row on a phone.
    const [c1, c2] = await ff.locator('.dmg-area').evaluateAll((cards) => cards.slice(0, 2).map((c) => c.getBoundingClientRect().top));
    assert.ok(c2 > c1 + 50, 'Cards stack on phones');
    await ff.getByRole('button', { name: 'Next', exact: true }).click();
    assert.match(await ff.innerText(), /Step 2 of 3/, 'Damage chosen: on to contact');
    await flat.close();
  }

  assert.equal(problems.length, 0, problems.join('\n'));
} finally {
  await browser.close();
  await vite.close();
}
console.log('Form browser check passed: 3-step quote request (no calendar), unfinished-request lead, folded optional details, area dropdown, VIN auto-fill, year/make/model dropdowns, typed fallbacks, appointment calendar, booking schedule settings, heard-about-us question, no calendar for quotations, booking from a quote, compressed photos, damage picture cards, price estimate, instant estimate to Omega, draft kept on refresh and submitted payload.');
