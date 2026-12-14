import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { createDb, createLimiter, REQUEST_STATUSES } from './db.mjs';
import { createGmailCopySender } from './customerCopy.mjs';
import { adminPage } from './adminPage.mjs';
import { findService } from '../src/content/services.js';
import { requestTypes } from '../src/integrations/contactValidation.js';
import { business } from '../src/content/business.js';
import {
  DEFAULT_SCHEDULE,
  HOLDING_STATUSES,
  centralNow,
  checkSchedule,
  findWindow,
  openingHours,
  isRealDate,
  windowText,
  windowTime,
} from '../src/content/schedule.js';
import { loadSchedule, saveSchedule } from './schedule.mjs';
import { buildAppointmentEmail, buildQuoteEmail, buildRebookEmail, buildReviewEmail, UNAVAILABLE_REASONS, button as emailButton, emailShell, para as emailPara } from './appointmentEmail.mjs';
import { checkQuote, createQuoteToken, newQuoteVersion } from './quote.mjs';
import { LEAD_KEEP_DAYS, LEAD_SHOW_AFTER_MINUTES } from './leads.mjs';
import { sendQuoteFollowUps, sendReminders, slotOf, updateStatuses } from './reminders.mjs';
import {
  DEFAULT_TECHNICIANS,
  TECHNICIAN_LIMITS,
  loadTechnicians,
  mergeTechnicians,
  saveTechnicians,
  technicianFor,
  technicianNames,
} from './technicians.mjs';
import { PHOTO_BUCKET } from './photos.mjs';
import { loadPriceBook, savePriceBook } from './pricing.mjs';
import { checkPriceBook, estimateFor } from '../src/content/pricing.js';
import { GLASS_PARTS, damageText } from '../src/content/damage.js';
import { services as SERVICE_LIST } from '../src/content/services.js';

export const PERMISSIONS = [
  'requests.view',
  'requests.edit',
  'requests.delete',
  'team.manage',
  'schedule.manage',
  'jobs.own',
];
export const ROLE_PRESETS = {
  viewer: ['requests.view'],
  editor: ['requests.view', 'requests.edit'],
  // Sees and finishes only the jobs they're assigned to (My jobs).
  technician: ['jobs.own'],
  manager: [...PERMISSIONS],
};
const ROLES = [...Object.keys(ROLE_PRESETS), 'custom'];

const SESSION_COOKIE = 'tmi_admin';
const SESSION_MS = 12 * 60 * 60 * 1000;
// "Remember me" keeps a session for 30 days; then the person signs in again.
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_MS = 10 * 60 * 1000;
const OTP_ATTEMPTS = 5;
const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_FROM = 'Total Mobile Install <amartin@totalmobileinstall.com>';

/** Returns "scrypt$salt$hash" for ADMIN_PASSWORD_HASH and stored passwords. */
export function hashAdminPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyAdminPassword(password, stored) {
  const [scheme, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = scryptSync(
    String(password ?? ''),
    Buffer.from(salt, 'base64url'),
    expected.length,
  );
  return expected.length > 0 && timingSafeEqual(actual, expected);
}

// Compared against when the email is unknown, so response time doesn't reveal accounts.
const DUMMY_HASH = hashAdminPassword(randomBytes(16).toString('hex'));
const sha = (value) => createHash('sha256').update(String(value)).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
const iso = (ms) => new Date(ms).toISOString();
const cleanEmail = (value) =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = (email) => email.length <= 254 && EMAIL.test(email);
const passwordProblem = (password) =>
  typeof password !== 'string' || password.length < 12
    ? 'Use a password of at least 12 characters.'
    : password.length > 200
      ? 'Use a password of 200 characters or fewer.'
      : null;

export function permissionsOf(user) {
  if (!user) return [];
  if (user.role === 'superadmin') return [...PERMISSIONS];
  return (user.permissions || []).filter((p) => PERMISSIONS.includes(p));
}

const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

function mailTemplate({ heading, lines, code, link, linkLabel }) {
  const text = [heading, '', ...lines, code ? `\nCode: ${code}` : '', link ? `\n${linkLabel}: ${link}` : '']
    .filter((l) => l !== '')
    .join('\n');
  // The same premium layout as the customer emails.
  const [intro = '', ...rest] = lines;
  const html = emailShell({
    eyebrow: 'Team account',
    heading,
    intro,
    body: [
      ...rest.map((l) => emailPara(l)),
      code
        ? `<tr><td class="px" style="padding:24px 40px 0;"><span style="display:inline-block;padding:14px 24px;background:#f6f8fc;border:1px dashed #c9d0e0;border-radius:12px;font:700 30px/36px Poppins,'Segoe UI',Helvetica,Arial,sans-serif;letter-spacing:8px;color:#010b3d;">${escapeHtml(code)}</span></td></tr>`
        : '',
    ].join('\n'),
    action: link ? emailButton(linkLabel, link) : '',
    help: false,
    footnote: `${business.name} admin. If you didn't expect this email, you can ignore it.`,
  });
  return { text, html };
}

/** Gmail (already used for customer copies) if set up, otherwise Resend, otherwise null. */
export function defaultMailer(env, request = fetch) {
  const gmail = createGmailCopySender(env);
  if (gmail) return gmail;
  if (!env.RESEND_API_KEY) return null;
  return async ({ to, subject, text, html }) => {
    const response = await request('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: RESEND_FROM, to: [to], subject, text, html }),
    });
    if (!response.ok) throw new Error(`Resend status ${response.status}`);
  };
}

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createAdminHandler({
  env = process.env,
  db = createDb(env),
  now = Date.now,
  sendMail = defaultMailer(env),
  buildHook = fetch,
} = {}) {
  const superEmail = cleanEmail(env.SUPERADMIN_EMAIL);
  // The superadmin password: plain ADMIN_PASSWORD (12+ characters), or a hash from npm run admin:hash.
  const plainPassword = env.ADMIN_PASSWORD || '';
  const superHash = plainPassword
    ? plainPassword.length >= 12
      ? hashAdminPassword(plainPassword)
      : ''
    : env.ADMIN_PASSWORD_HASH || '';
  const { limited } = createLimiter({ db, now });

  const json = (status, body, extra = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...securityHeaders, 'Content-Type': 'application/json', ...extra },
    });

  // maxAge null = a browser-session cookie (gone when the browser closes).
  const sessionCookie = (request, value, maxAge) => {
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
    const age = maxAge == null ? '' : `; Max-Age=${maxAge}`;
    return `${SESSION_COOKIE}=${value}; Path=/${age}; HttpOnly; SameSite=Strict${secure}`;
  };

  const readCookie = (request) =>
    request.headers
      .get('cookie')
      ?.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`))?.[1];

  async function readBody(request) {
    const text = await request.text();
    if (text.length > 8192) throw new HttpError(413, 'Too large.');
    try {
      const body = JSON.parse(text || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
      return body;
    } catch {
      throw new HttpError(400, 'Bad request.');
    }
  }

  async function guard(key, maximum) {
    if (await limited(key, maximum))
      throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.');
  }

  async function mail(to, subject, content) {
    if (!sendMail) throw new HttpError(503, 'Email sending is not set up yet.');
    try {
      await sendMail({ to, subject, ...mailTemplate(content) });
    } catch (error) {
      console.error('[admin] Email could not be sent', {
        errorType: error?.code || error?.name || 'unknown',
      });
      throw new HttpError(502, 'The email could not be sent. Try again.');
    }
  }

  // ---- sessions ----
  async function startSession(request, user, remember = false) {
    const lifetime = remember ? REMEMBER_MS : SESSION_MS;
    const token = newToken();
    await db.insert('admin_sessions', {
      user_id: user.id,
      token_hash: sha(token),
      expires_at: iso(now() + lifetime),
    });
    await db.update('admin_users', { id: `eq.${user.id}` }, { last_login_at: iso(now()) });
    return sessionCookie(request, token, remember ? lifetime / 1000 : null);
  }

  async function currentUser(request) {
    const token = readCookie(request);
    if (!token || token.length > 100) return null;
    const [session] = await db.select('admin_sessions', { token_hash: `eq.${sha(token)}` });
    if (!session || Date.parse(session.expires_at) <= now()) return null;
    const [user] = await db.select('admin_users', { id: `eq.${session.user_id}` });
    if (!user?.active) return null;
    // A superadmin row only counts while it still matches SUPERADMIN_EMAIL.
    if (user.role === 'superadmin' && user.email !== superEmail) return null;
    return user;
  }

  // ---- one-time codes ----
  async function sendCode(email, purpose, payload, subject, heading) {
    const code = String(randomInt(0, 1000000)).padStart(6, '0');
    const salt = randomBytes(16).toString('hex');
    await db.insert('admin_otps', {
      email,
      purpose,
      payload,
      salt,
      code_hash: sha(`${salt}:${code}`),
      expires_at: iso(now() + OTP_MS),
    });
    await mail(email, subject, {
      heading,
      lines: ['Enter this code on the admin page. It expires in 10 minutes.'],
      code,
    });
  }

  /** Returns the matching unused code row, or throws. Counts wrong attempts. */
  async function useCode(email, purpose, code) {
    const [otp] = await db.select(
      'admin_otps',
      { email: `eq.${email}`, purpose: `eq.${purpose}`, used_at: 'is.null' },
      { order: 'created_at.desc', limit: 1 },
    );
    const wrong = new HttpError(400, 'That code is wrong or has expired. Request a new one.');
    if (!otp || Date.parse(otp.expires_at) <= now() || otp.attempts >= OTP_ATTEMPTS)
      throw wrong;
    const given = Buffer.from(sha(`${otp.salt}:${String(code ?? '').trim()}`));
    const expected = Buffer.from(otp.code_hash);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      await db.update('admin_otps', { id: `eq.${otp.id}` }, { attempts: otp.attempts + 1 });
      throw wrong;
    }
    await db.update('admin_otps', { id: `eq.${otp.id}` }, { used_at: iso(now()) });
    return otp;
  }

  // ---- invites ----
  async function openInvite(token) {
    if (typeof token !== 'string' || !token || token.length > 100)
      throw new HttpError(400, 'This invite link is not valid.');
    const [invite] = await db.select('admin_invites', { token_hash: `eq.${sha(token)}` });
    if (!invite || invite.revoked || invite.used_at || Date.parse(invite.expires_at) <= now())
      throw new HttpError(400, 'This invite link has expired or was already used. Ask for a new one.');
    return invite;
  }

  async function userByEmail(email) {
    return (await db.select('admin_users', { email: `eq.${email}` }))[0] || null;
  }

  /** Permissions from a role choice; non-superadmins cannot grant more than they hold. */
  function grantFor(actor, role, permissions) {
    if (!ROLES.includes(role)) throw new HttpError(400, 'Choose a valid role.');
    const list =
      role === 'custom'
        ? [...new Set((Array.isArray(permissions) ? permissions : []).filter((p) => PERMISSIONS.includes(p)))]
        : ROLE_PRESETS[role];
    const mine = permissionsOf(actor);
    if (list.some((p) => !mine.includes(p)))
      throw new HttpError(403, 'You cannot grant permissions you do not have.');
    return list;
  }

  const publicUser = ({ password_hash: _hidden, ...user }) => ({
    ...user,
    permissions: permissionsOf(user),
  });

  // schedule: the owner's booking settings, for window names. A window the owner
  // has since removed still shows its times.
  // The customer's booking link for a sent quote (signed; see server/quote.mjs).
  // linkBase is the site address the admin is using, so links match the deploy.
  let linkBase = '';
  const quoteLink = (row) =>
    row.quote?.v && env.ACTION_TOKEN_SECRET && linkBase
      ? `${linkBase}/book-appointment?t=${createQuoteToken({ secret: env.ACTION_TOKEN_SECRET, id: row.id, version: row.quote.v, now: now() })}`
      : null;
  // team: the technicians list, for the names of the people assigned.
  const shapeRequest = (row, schedule = DEFAULT_SCHEDULE, team = DEFAULT_TECHNICIANS) => ({
    ...row,
    service_name: findService(row.service_id)?.name || row.service_id,
    request_type_label: requestTypes[row.request_type] || row.request_type,
    window_label: windowText(row.preferred_window, schedule) || null,
    window_name: findWindow(row.preferred_window, schedule)?.label || (row.preferred_window ? 'Earlier window' : null),
    window_time: windowTime(row.preferred_window) || null,
    technician_ids: Array.isArray(row.technician_ids) ? row.technician_ids : [],
    technician_names: technicianNames(row.technician_ids, team),
    quote_link: quoteLink(row),
    photo_count: Array.isArray(row.photos) ? row.photos.length : 0,
    damage_text: damageText({ damagedParts: row.damaged_parts || [], damageType: row.damage_type, damageSize: row.damage_size }) || null,
  });

  /**
   * Emails the customer about their appointment. Never fails the action itself:
   * returns 'sent', 'failed', or 'off' when email isn't set up.
   */
  async function notifyCustomer(kind, row, schedule, team = DEFAULT_TECHNICIANS) {
    if (!sendMail || !row?.email) return 'off';
    try {
      await sendMail({
        to: row.email,
        ...buildAppointmentEmail({ kind, row, schedule, technicians: technicianNames(row.technician_ids, team) }),
      });
      return 'sent';
    } catch (error) {
      console.error('[admin] Appointment email failed', { kind, errorType: error?.name || 'unknown' });
      return 'failed';
    }
  }
  const windowTaken = () =>
    new HttpError(409, 'Another request already holds that time window. Choose another, or free that one first.');

  // ---- routes ----
  async function route(request, ip, url, path) {
    linkBase = String(env.QUOTE_BASE_URL || url.origin).replace(/\/+$/, '');
    const method = request.method;
    if (method !== 'GET' && request.headers.get('origin') !== url.origin)
      throw new HttpError(403, 'Forbidden.');

    if (path === '/api/admin/login' && method === 'POST') {
      const body = await readBody(request);
      const email = cleanEmail(body.email);
      await guard(`admin-login:${ip}`, 10);
      await guard(`admin-login:${sha(email)}`, 10);
      const wrong = new HttpError(401, 'Wrong email or password.');
      if (superEmail && superHash && email === superEmail) {
        if (!verifyAdminPassword(body.password, superHash)) throw wrong;
        const user = await db.insert(
          'admin_users',
          { email, password_hash: superHash, role: 'superadmin', permissions: [], active: true },
          { upsertOn: 'email' },
        );
        return json(200, { ok: true }, { 'Set-Cookie': await startSession(request, user, body.remember === true) });
      }
      const user = await userByEmail(email);
      const ok = verifyAdminPassword(body.password, user?.password_hash || DUMMY_HASH);
      if (!user || !ok || user.role === 'superadmin') throw wrong;
      if (!user.active) throw new HttpError(403, 'This account is deactivated. Contact the superadmin.');
      return json(200, { ok: true }, { 'Set-Cookie': await startSession(request, user, body.remember === true) });
    }

    if (path === '/api/admin/logout' && method === 'POST') {
      const token = readCookie(request);
      if (token && token.length <= 100)
        await db.remove('admin_sessions', { token_hash: `eq.${sha(token)}` });
      return json(200, { ok: true }, { 'Set-Cookie': sessionCookie(request, '', 0) });
    }

    if (path === '/api/admin/invite/check' && method === 'POST') {
      const invite = await openInvite((await readBody(request)).token);
      return json(200, { email: invite.email, role: invite.role });
    }

    if (path === '/api/admin/invite/accept' && method === 'POST') {
      const body = await readBody(request);
      const invite = await openInvite(body.token);
      const problem = passwordProblem(body.password);
      if (problem) throw new HttpError(400, problem);
      if (await userByEmail(invite.email)) throw new HttpError(409, 'An account with this email already exists.');
      await guard(`admin-otp:${ip}`, 10);
      await guard(`admin-otp:${sha(invite.email)}`, 3);
      await sendCode(
        invite.email,
        'invite',
        { invite_id: invite.id, password_hash: hashAdminPassword(body.password) },
        `Your ${business.name} admin code`,
        'Confirm your admin account',
      );
      return json(200, { sent: true, email: invite.email });
    }

    if (path === '/api/admin/invite/verify' && method === 'POST') {
      const body = await readBody(request);
      const invite = await openInvite(body.token);
      await guard(`admin-verify:${ip}`, 20);
      const otp = await useCode(invite.email, 'invite', body.code);
      if (otp.payload?.invite_id !== invite.id || !otp.payload?.password_hash)
        throw new HttpError(400, 'That code is wrong or has expired. Request a new one.');
      if (await userByEmail(invite.email)) throw new HttpError(409, 'An account with this email already exists.');
      const user = await db.insert('admin_users', {
        email: invite.email,
        password_hash: otp.payload.password_hash,
        role: invite.role,
        permissions: invite.permissions,
        active: true,
      });
      await db.update('admin_invites', { id: `eq.${invite.id}` }, { used_at: iso(now()) });
      return json(200, { ok: true }, { 'Set-Cookie': await startSession(request, user) });
    }

    if (path === '/api/admin/password/forgot' && method === 'POST') {
      const email = cleanEmail((await readBody(request)).email);
      if (!sendMail) throw new HttpError(503, 'Email sending is not set up yet.');
      await guard(`admin-otp:${ip}`, 10);
      await guard(`admin-otp:${sha(email)}`, 3);
      const user = validEmail(email) ? await userByEmail(email) : null;
      // Same answer whether or not the account exists.
      if (user?.active && user.role !== 'superadmin')
        await sendCode(email, 'reset', {}, `Reset your ${business.name} admin password`, 'Reset your password');
      return json(200, { sent: true });
    }

    if (path === '/api/admin/password/reset' && method === 'POST') {
      const body = await readBody(request);
      const email = cleanEmail(body.email);
      const problem = passwordProblem(body.password);
      if (problem) throw new HttpError(400, problem);
      await guard(`admin-verify:${ip}`, 20);
      const user = await userByEmail(email);
      if (!user?.active || user.role === 'superadmin')
        throw new HttpError(400, 'That code is wrong or has expired. Request a new one.');
      await useCode(email, 'reset', body.code);
      await db.update('admin_users', { id: `eq.${user.id}` }, { password_hash: hashAdminPassword(body.password) });
      await db.remove('admin_sessions', { user_id: `eq.${user.id}` });
      return json(200, { ok: true });
    }

    // ---- everything below needs a signed-in, active account ----
    const actor = await currentUser(request);
    if (!actor) return json(401, { error: 'Sign in first.' });
    const can = permissionsOf(actor);
    const need = (permission) => {
      if (!can.includes(permission)) throw new HttpError(403, 'You do not have permission for this.');
    };
    // Technician accounts see only jobs they're assigned to (jobs.own without requests.view).
    const ownOnly = !can.includes('requests.view') && can.includes('jobs.own');
    const myTech = async () => technicianFor(actor, await loadTechnicians(db));
    const isMine = async (row) => {
      const me = await myTech();
      return Boolean(me && (row.technician_ids || []).includes(me.id));
    };
    // What a technician sees of a job: no quote, prices or marketing answers.
    const forTech = (shaped) => {
      const { quote, quote_link, heard_from, heard_from_detail, estimate, ...rest } = shaped;
      return rest;
    };

    if (path === '/api/admin/me' && method === 'GET')
      return json(200, {
        email: actor.email,
        role: actor.role,
        permissions: can,
        allPermissions: PERMISSIONS,
        technicianId: technicianFor(actor, await loadTechnicians(db))?.id || null,
        roles: ROLE_PRESETS,
        createdAt: actor.created_at || null,
        lastLoginAt: actor.last_login_at || null,
      });

    // "Didn't finish": customers who gave a name and phone but never sent the request.
    if (path === '/api/admin/leads' && method === 'GET') {
      need('requests.view');
      const t = now();
      const rows = await db.select(
        'request_leads',
        {
          completed_at: 'is.null',
          dismissed_at: 'is.null',
          and: `(created_at.lte.${new Date(t - LEAD_SHOW_AFTER_MINUTES * 60_000).toISOString()},created_at.gte.${new Date(t - LEAD_KEEP_DAYS * 86_400_000).toISOString()})`,
        },
        { order: 'created_at.desc', limit: 50 },
      );
      return json(200, {
        leads: rows.map((row) => ({
          id: row.id,
          full_name: row.full_name,
          phone: row.phone,
          location: row.location,
          service_name: findService(row.service_id)?.name || null,
          request_type_label: requestTypes[row.request_type] || null,
          created_at: row.created_at,
        })),
      });
    }
    const leadMatch = path.match(/^\/api\/admin\/leads\/([^/]+)\/dismiss$/);
    if (leadMatch && method === 'POST') {
      need('requests.edit');
      if (!UUID.test(leadMatch[1])) throw new HttpError(400, 'Bad id.');
      const [row] = await db.update('request_leads', { id: `eq.${leadMatch[1]}` }, { dismissed_at: new Date(now()).toISOString() });
      if (!row) return json(404, { error: 'Not found.' });
      return json(200, { ok: true });
    }

    if (path === '/api/admin/stats' && method === 'GET') {
      need('requests.view');
      const counts = Object.fromEntries(
        await Promise.all(
          REQUEST_STATUSES.map(async (s) => [s, await db.count('requests', { status: `eq.${s}` })]),
        ),
      );
      const urgent = await db.count('requests', { status: 'eq.new', request_type: 'eq.urgent' });
      const { rows } = await db.listRequests({ status: 'new', limit: 6, offset: 0 });
      const [schedule, team] = await Promise.all([loadSchedule(db), loadTechnicians(db)]);
      // Quotes sent from admin: how many were booked, declined or are still waiting, and their value.
      const quoted = await db.select('requests', { quote_sent_at: 'not.is.null' }, { limit: 2000 });
      const quotes = { sent: quoted.length, booked: 0, declined: 0, waiting: 0, sentValue: 0, bookedValue: 0 };
      for (const q of quoted) {
        const cents = q.quote?.total_cents || 0;
        quotes.sentValue += cents;
        if (q.quote_accepted_at) {
          quotes.booked += 1;
          quotes.bookedValue += cents;
        } else if (q.quote_declined_at) quotes.declined += 1;
        else if (HOLDING_STATUSES.includes(q.status)) quotes.waiting += 1;
      }
      // How customers heard about us (the optional form question).
      const sources = Object.fromEntries(
        await Promise.all(
          ['website', 'facebook', 'referral', 'other'].map(async (s) => [s, await db.count('requests', { heard_from: `eq.${s}` })]),
        ),
      );
      return json(200, {
        quotes,
        sources,
        counts,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        urgent,
        latestNew: rows.map((row) => shapeRequest(row, schedule, team)),
      });
    }

    if (path === '/api/admin/password/change' && method === 'POST') {
      if (actor.role === 'superadmin')
        throw new HttpError(400, 'The superadmin password is set in Netlify (ADMIN_PASSWORD).');
      const body = await readBody(request);
      await guard(`admin-change:${actor.id}`, 10);
      if (!verifyAdminPassword(body.current, actor.password_hash))
        throw new HttpError(400, 'Your current password is not correct.');
      const problem = passwordProblem(body.password);
      if (problem) throw new HttpError(400, problem);
      await db.update('admin_users', { id: `eq.${actor.id}` }, { password_hash: hashAdminPassword(body.password) });
      await db.remove('admin_sessions', { user_id: `eq.${actor.id}`, token_hash: `neq.${sha(readCookie(request))}` });
      return json(200, { ok: true });
    }

    if (path === '/api/admin/sessions/others' && method === 'DELETE') {
      const removed = await db.remove('admin_sessions', {
        user_id: `eq.${actor.id}`,
        token_hash: `neq.${sha(readCookie(request))}`,
      });
      return json(200, { ok: true, signedOut: removed.length });
    }

    // Price lines for one request, to fill in its quote (the estimate saved with it, or a fresh one).
    const estMatch = path.match(/^\/api\/admin\/requests\/([^/]+)\/estimate$/);
    if (estMatch && method === 'GET') {
      need('requests.edit');
      if (!UUID.test(estMatch[1])) throw new HttpError(400, 'Bad id.');
      const [row] = await db.select('requests', { id: `eq.${estMatch[1]}` }, { limit: 1 });
      if (!row) return json(404, { error: 'Not found.' });
      const fresh = estimateFor(await loadPriceBook(db), { serviceId: row.service_id, parts: row.damaged_parts || [], make: row.vehicle_make || '' });
      return json(200, { estimate: fresh || row.estimate || null });
    }

    // A request's photo, served to signed-in staff only (the storage bucket is private).
    const photoMatch = path.match(/^\/api\/admin\/requests\/([^/]+)\/photos\/([1-9])$/);
    if (photoMatch && method === 'GET') {
      if (!UUID.test(photoMatch[1])) throw new HttpError(400, 'Bad id.');
      if (!ownOnly) need('requests.view');
      const [row] = await db.select('requests', { id: `eq.${photoMatch[1]}` }, { limit: 1 });
      const stored = row && (row.photos || [])[Number(photoMatch[2]) - 1];
      if (!stored || (ownOnly && !(await isMine(row)))) return json(404, { error: 'Not found.' });
      const file = await db.downloadPhoto(stored, PHOTO_BUCKET);
      if (!file) return json(404, { error: 'Not found.' });
      return new Response(file.bytes, {
        status: 200,
        headers: { ...securityHeaders, 'Content-Type': file.type, 'Cache-Control': 'private, max-age=3600' },
      });
    }

    // One day of jobs for a technician: booked windows that day, plus urgent jobs
    // with no time yet. Technician accounts always get their own jobs.
    if (path === '/api/admin/jobs' && method === 'GET') {
      if (!ownOnly) need('requests.view');
      const date = url.searchParams.get('date') || '';
      if (!isRealDate(date)) throw new HttpError(400, 'Give a date as YYYY-MM-DD.');
      const [schedule, team] = await Promise.all([loadSchedule(db), loadTechnicians(db)]);
      const me = technicianFor(actor, team);
      const tech = ownOnly ? me?.id || '__none__' : url.searchParams.get('tech') || '';
      const assigned = (row) => {
        const ids = row.technician_ids || [];
        return !tech || (tech === 'none' ? !ids.length : ids.includes(tech));
      };
      const booked = (await db.listAppointments({ from: date, to: date })).filter(assigned);
      booked.sort((a, b) => (a.preferred_window < b.preferred_window ? -1 : 1));
      const asap = (
        await db.select('requests', { request_type: 'eq.urgent', preferred_date: 'is.null' }, { order: 'created_at.asc', limit: 200 })
      ).filter((row) => HOLDING_STATUSES.includes(row.status) && assigned(row));
      const shape = (row) => (ownOnly ? forTech(shapeRequest(row, schedule, team)) : shapeRequest(row, schedule, team));
      return json(200, { date, tech: tech === '__none__' ? null : tech, me: me?.id || null, rows: booked.map(shape), asap: asap.map(shape) });
    }

    // Appointments holding a time window, for the calendar page (at most ~6 weeks).
    if (path === '/api/admin/appointments' && method === 'GET') {
      need('requests.view');
      const from = url.searchParams.get('from') || '';
      const to = url.searchParams.get('to') || '';
      if (!isRealDate(from) || !isRealDate(to) || from > to || Date.parse(to) - Date.parse(from) > 45 * 86400000)
        throw new HttpError(400, 'Give from and to dates, at most 45 days apart.');
      const [rows, schedule, team] = await Promise.all([db.listAppointments({ from, to }), loadSchedule(db), loadTechnicians(db)]);
      // Window ids are "HHMM-HHMM", so sorting them as text puts them in time order.
      rows.sort((a, b) =>
        a.preferred_date === b.preferred_date
          ? (a.preferred_window < b.preferred_window ? -1 : 1)
          : a.preferred_date < b.preferred_date ? -1 : 1,
      );
      return json(200, { rows: rows.map((row) => shapeRequest(row, schedule, team)), schedule });
    }

    // Technicians the team can assign. Everyone signed in can see them; changing needs schedule.manage.
    if (path === '/api/admin/technicians' && method === 'GET')
      return json(200, { technicians: await loadTechnicians(db) });
    if (path === '/api/admin/technicians' && method === 'PUT') {
      need('schedule.manage');
      const body = await readBody(request);
      const { errors, list } = mergeTechnicians(await loadTechnicians(db), body.technicians);
      if (errors.length) return json(400, { error: errors[0], errors });
      await saveTechnicians(db, list, actor.id);
      return json(200, { technicians: list });
    }

    // The owner's price book: lines per service, glass part and make, plus tax and mobile fee.
    if (path === '/api/admin/price-book' && method === 'GET') {
      need('requests.view');
      return json(200, {
        book: await loadPriceBook(db),
        services: SERVICE_LIST.filter((x) => !x.unavailable).map((x) => ({ id: x.id, name: x.name })),
        parts: GLASS_PARTS,
      });
    }
    if (path === '/api/admin/price-book' && method === 'PUT') {
      need('schedule.manage');
      const body = await readBody(request);
      const { errors, book } = checkPriceBook(body.book, SERVICE_LIST.map((x) => x.id));
      if (errors.length) return json(400, { error: errors[0], errors });
      await savePriceBook(db, book, actor.id);
      return json(200, { book });
    }

    // The owner's booking schedule: time windows, working days, notice and closed dates.
    // Everyone signed in can see it; changing it needs schedule.manage.
    if (path === '/api/admin/schedule' && method === 'GET')
      return json(200, { schedule: await loadSchedule(db), defaults: DEFAULT_SCHEDULE });
    if (path === '/api/admin/schedule' && method === 'PUT') {
      need('schedule.manage');
      const body = await readBody(request);
      const { errors, schedule } = checkSchedule(body.schedule);
      if (errors.length) return json(400, { error: errors[0], errors });
      const previous = await loadSchedule(db);
      await saveSchedule(db, schedule, actor.id);
      // The opening hours printed on the pages are built in, so a change to the
      // days or hours asks Netlify for a fresh build (NETLIFY_BUILD_HOOK_URL).
      const hoursChanged = JSON.stringify(openingHours(previous)) !== JSON.stringify(openingHours(schedule));
      let rebuild = hoursChanged ? 'off' : 'not needed';
      const hook = String(env.NETLIFY_BUILD_HOOK_URL || '').trim();
      if (hoursChanged && hook.startsWith('https://api.netlify.com/build_hooks/')) {
        try {
          const response = await buildHook(hook, { method: 'POST', signal: AbortSignal.timeout(8000) });
          rebuild = response.ok ? 'started' : 'failed';
        } catch {
          rebuild = 'failed';
        }
        if (rebuild === 'failed') console.error('[admin] Build hook failed after a schedule change');
      }
      return json(200, { schedule, rebuild });
    }

    if (path === '/api/admin/requests' && method === 'GET') {
      need('requests.view');
      const status = url.searchParams.get('status') || '';
      if (status && !REQUEST_STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
      const page = Math.max(1, Math.floor(Number(url.searchParams.get('page')) || 1));
      const search = url.searchParams.get('q') || '';
      const [{ rows, total }, schedule, team] = await Promise.all([
        db.listRequests({ status, search, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
        loadSchedule(db),
        loadTechnicians(db),
      ]);
      return json(200, { rows: rows.map((row) => shapeRequest(row, schedule, team)), total, page, pageSize: PAGE_SIZE, statuses: REQUEST_STATUSES });
    }

    const requestMatch = path.match(/^\/api\/admin\/requests\/([^/]+)$/);
    if (requestMatch) {
      if (!UUID.test(requestMatch[1])) throw new HttpError(400, 'Bad id.');
      const filter = { id: `eq.${requestMatch[1]}` };
      if (method === 'PATCH') {
        if (!ownOnly) need('requests.edit');
        const body = await readBody(request);
        if (ownOnly) {
          const [mine] = await db.select('requests', filter, { limit: 1 });
          if (!mine || !(await isMine(mine))) return json(404, { error: 'Not found.' });
          if (body.technicians !== undefined || (body.status !== undefined && !(body.status === 'closed' && mine.status === 'booked')))
            throw new HttpError(403, 'You can add notes and mark your booked jobs done.');
        }
        const patch = {};
        if (body.status !== undefined) {
          if (!REQUEST_STATUSES.includes(body.status)) throw new HttpError(400, 'Unknown status.');
          patch.status = body.status;
        }
        if (body.notes !== undefined) {
          if (typeof body.notes !== 'string' || body.notes.length > 2000)
            throw new HttpError(400, 'Notes must be 2000 characters or fewer.');
          patch.notes = body.notes;
        }
        const team = await loadTechnicians(db);
        const [before] = await db.select('requests', filter, { limit: 1 });
        if (!before) return json(404, { error: 'Not found.' });
        // Technicians: one or several. Someone removed from the team can stay on a job they already had.
        if (body.technicians !== undefined) {
          const ids = Array.isArray(body.technicians) ? [...new Set(body.technicians.map(String))] : null;
          const allowed = (id) => team.some((t) => t.id === id && t.active) || (before.technician_ids || []).includes(id);
          if (!ids || ids.length > TECHNICIAN_LIMITS.perRequest || !ids.every(allowed))
            throw new HttpError(400, 'Choose technicians from the team list.');
          patch.technician_ids = ids;
          // Assigning someone to a new request means the team is on it.
          if (ids.length && before.status === 'new' && body.status === undefined) patch.status = 'contacted';
        }
        if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to update.');
        // Confirming emails the customer their technician, so someone must be assigned first.
        if (patch.status === 'booked' && before.status !== 'booked' && slotOf(before) && !(patch.technician_ids || before.technician_ids || []).length)
          throw new HttpError(400, 'Assign a technician before confirming the appointment.');
        let row;
        try {
          [row] = await db.update('requests', filter, patch);
        } catch (error) {
          // Reopening a request whose time window another request now holds.
          if (error?.status === 409)
            throw new HttpError(409, 'Another request now holds this time window. Keep it as Done, or ask the customer for a new time.');
          throw error;
        }
        const schedule = await loadSchedule(db);
        // Marking an appointment Booked confirms it: the customer gets one email per booked time.
        let emailed = null;
        if (row && row.status === 'booked' && before.status !== 'booked' && slotOf(row) && row.confirmed_slot !== slotOf(row)) {
          emailed = await notifyCustomer('confirmed', row, schedule, team);
          if (emailed === 'sent') [row] = await db.update('requests', filter, { confirmed_slot: slotOf(row) });
        }
        // A booked job marked Done: thank the customer and ask for a Google review, once.
        let reviewed = null;
        if (row && row.status === 'closed' && before.status === 'booked' && !row.review_sent_at && row.email && body.review !== false) {
          reviewed = 'off';
          if (sendMail) {
            try {
              await sendMail({ to: row.email, ...buildReviewEmail({ row, technicians: technicianNames(row.technician_ids, team) }) });
              reviewed = 'sent';
              [row] = await db.update('requests', filter, { review_sent_at: new Date(now()).toISOString() });
            } catch (error) {
              console.error('[admin] Review email failed', { errorType: error?.name || 'unknown' });
              reviewed = 'failed';
            }
          }
        }
        if (!row) return json(404, { error: 'Not found.' });
        const shaped = shapeRequest(row, schedule, team);
        return json(200, { row: ownOnly ? forTech(shaped) : shaped, emailed, reviewed });
      }
      if (method === 'GET') {
        if (!ownOnly) need('requests.view');
        const [found] = await db.select('requests', filter, { limit: 1 });
        if (!found || (ownOnly && !(await isMine(found))))
          return json(404, { error: 'This request was not found. It may have been deleted.' });
        const [schedule, team] = await Promise.all([loadSchedule(db), loadTechnicians(db)]);
        const shaped = shapeRequest(found, schedule, team);
        return json(200, { row: ownOnly ? forTech(shaped) : shaped });
      }
      if (method === 'DELETE') {
        need('requests.delete');
        const removed = await db.remove('requests', filter);
        return removed.length ? json(200, { ok: true }) : json(404, { error: 'Not found.' });
      }
    }

    // Send (or update and resend) a quotation with its booking link.
    // The customer said no: close the quote so it leaves the open work.
    const declineMatch = path.match(/^\/api\/admin\/requests\/([^/]+)\/quote\/decline$/);
    if (declineMatch && method === 'POST') {
      need('requests.edit');
      if (!UUID.test(declineMatch[1])) throw new HttpError(400, 'Bad id.');
      const filter = { id: `eq.${declineMatch[1]}` };
      const [before] = await db.select('requests', filter, { limit: 1 });
      if (!before) return json(404, { error: 'Not found.' });
      if (before.request_type !== 'quotation' || before.quote_accepted_at)
        throw new HttpError(400, 'Only open quotation requests can be declined.');
      const [row] = await db.update('requests', filter, { status: 'closed', quote_declined_at: new Date(now()).toISOString() });
      const [schedule, team] = await Promise.all([loadSchedule(db), loadTechnicians(db)]);
      return json(200, { row: shapeRequest(row, schedule, team) });
    }

    const quoteMatch = path.match(/^\/api\/admin\/requests\/([^/]+)\/quote$/);
    if (quoteMatch && method === 'POST') {
      need('requests.edit');
      if (!UUID.test(quoteMatch[1])) throw new HttpError(400, 'Bad id.');
      if (!env.ACTION_TOKEN_SECRET) throw new HttpError(503, 'Set ACTION_TOKEN_SECRET in Netlify before sending quotes.');
      const filter = { id: `eq.${quoteMatch[1]}` };
      const [before] = await db.select('requests', filter, { limit: 1 });
      if (!before) return json(404, { error: 'Not found.' });
      if (before.quote_accepted_at) throw new HttpError(409, 'The customer already booked from this quote.');
      if (before.request_type !== 'quotation' || !HOLDING_STATUSES.includes(before.status))
        throw new HttpError(400, 'Quotes can be sent for open quotation requests only.');
      const body = await readBody(request);
      const { errors, quote } = checkQuote(body);
      if (errors.length) return json(400, { error: errors[0], errors });
      const sentAt = new Date(now()).toISOString();
      let [row] = await db.update('requests', filter, {
        quote: { ...quote, v: newQuoteVersion(), sent_at: sentAt, sent_by: actor.email },
        quote_sent_at: sentAt,
        quote_followup_at: null,
        quote_declined_at: null,
        ...(before.status === 'new' ? { status: 'contacted' } : {}),
      });
      const [schedule, team] = await Promise.all([loadSchedule(db), loadTechnicians(db)]);
      const link = quoteLink(row);
      // Never email a quote without its booking link.
      if (!link) throw new HttpError(500, 'The booking link could not be created, so the quote was saved but not emailed. Try again, or contact support.');
      let emailed = 'off';
      if (sendMail && row.email) {
        try {
          await sendMail({ to: row.email, ...buildQuoteEmail({ row, quote: row.quote, link }) });
          emailed = 'sent';
        } catch (error) {
          console.error('[admin] Quote email failed', { errorType: error?.name || 'unknown' });
          emailed = 'failed';
        }
      }
      return json(200, { row: shapeRequest(row, schedule, team), emailed, link });
    }

    // Appointment actions from the request detail: move to a new time, or cancel.
    const apptMatch = path.match(/^\/api\/admin\/requests\/([^/]+)\/(reschedule|cancel|unavailable)$/);
    if (apptMatch && method === 'POST') {
      need('requests.edit');
      if (!UUID.test(apptMatch[1])) throw new HttpError(400, 'Bad id.');
      const filter = { id: `eq.${apptMatch[1]}` };
      const [before] = await db.select('requests', filter, { limit: 1 });
      if (!before) return json(404, { error: 'Not found.' });
      if (!HOLDING_STATUSES.includes(before.status))
        throw new HttpError(400, 'This request is marked Done. Set it back to New first if the customer still wants a visit.');
      const [schedule, team] = await Promise.all([loadSchedule(db), loadTechnicians(db)]);
      const body = await readBody(request);

      if (apptMatch[2] === 'reschedule') {
        const date = String(body.date || '');
        const windowId = String(body.window || '');
        if (!isRealDate(date) || date < centralNow(now()).date) throw new HttpError(400, 'Choose today or a later date.');
        if (!findWindow(windowId, schedule)) throw new HttpError(400, 'Choose one of the time windows.');
        if (before.preferred_date === date && before.preferred_window === windowId)
          throw new HttpError(400, 'That is already the appointment time.');
        let row;
        try {
          [row] = await db.update('requests', filter, { preferred_date: date, preferred_window: windowId });
        } catch (error) {
          if (error?.status === 409) throw windowTaken();
          throw error;
        }
        // A confirmed appointment that moves gets a "new time" email; unconfirmed ones are confirmed later.
        let emailed = null;
        if (row.status === 'booked' && body.notify !== false) {
          emailed = await notifyCustomer('changed', row, schedule, team);
          if (emailed === 'sent') [row] = await db.update('requests', filter, { confirmed_slot: slotOf(row) });
        }
        return json(200, { row: shapeRequest(row, schedule, team), emailed });
      }

      // The time can't happen after all (an emergency, sick technician, weather…):
      // free the window, say sorry, and send a private link to pick a new time.
      if (apptMatch[2] === 'unavailable') {
        if (!slotOf(before)) throw new HttpError(400, 'This request has no appointment time.');
        const preset = UNAVAILABLE_REASONS[body.reason] ?? null;
        if (preset === null) throw new HttpError(400, 'Choose a reason.');
        // The team's own words, shown to the customer after the chosen reason.
        const note = String(body.note ?? '').replace(/\s+/g, ' ').trim();
        if (note.length > 300) throw new HttpError(400, 'Keep the note to 300 characters.');
        if (body.reason === 'other' && !note) throw new HttpError(400, 'Write the reason the customer will see.');
        const reason = [preset, note].filter(Boolean).join(' ');
        if (!env.ACTION_TOKEN_SECRET || !linkBase) throw new HttpError(503, 'Booking links are not set up yet.');
        const version = newQuoteVersion();
        let [row] = await db.update('requests', filter, {
          preferred_window: null,
          status: 'contacted',
          confirmed_slot: null,
          reminder_sent_for: null,
          rebook_v: version,
          rebook_reason: reason,
          rebook_sent_at: new Date(now()).toISOString(),
        });
        const link = `${linkBase}/book-appointment?t=${createQuoteToken({ secret: env.ACTION_TOKEN_SECRET, id: before.id, version, kind: 'r', now: now() })}`;
        let emailed = 'off';
        if (sendMail && before.email) {
          try {
            await sendMail({ to: before.email, ...buildRebookEmail({ row: before, schedule, reason, link }) });
            emailed = 'sent';
          } catch (error) {
            console.error('[admin] Rebook email failed', { errorType: error?.name || 'unknown' });
            emailed = 'failed';
          }
        }
        return json(200, { row: shapeRequest(row, schedule, team), emailed, link });
      }

      // Cancel: close the request (frees the window) and tell the customer.
      if (!slotOf(before)) throw new HttpError(400, 'This request has no appointment time to cancel.');
      const [row] = await db.update('requests', filter, { status: 'closed' });
      const emailed = body.notify === false ? null : await notifyCustomer('cancelled', before, schedule, team);
      return json(200, { row: shapeRequest(row, schedule, team), emailed });
    }

    // Send tomorrow's reminders now (the daily job does this automatically on the live site).
    if (path === '/api/admin/reminders' && method === 'POST') {
      need('requests.edit');
      if (!sendMail) throw new HttpError(503, 'Email sending is not set up yet.');
      const reminders = await sendReminders({ db, sendMail, now: now() });
      const followUps = await sendQuoteFollowUps({ db, sendMail, now: now(), secret: env.ACTION_TOKEN_SECRET, base: linkBase });
      const statuses = await updateStatuses({ db, sendMail, now: now() });
      return json(200, { ...reminders, followUps, statuses });
    }

    if (path === '/api/admin/team' && method === 'GET') {
      need('team.manage');
      const users = await db.select('admin_users', {}, { order: 'created_at.asc' });
      const invites = (
        await db.select('admin_invites', { used_at: 'is.null', revoked: 'eq.false' }, { order: 'created_at.desc' })
      ).filter((i) => Date.parse(i.expires_at) > now());
      return json(200, {
        me: actor.id,
        users: users
          .filter((u) => u.role !== 'superadmin' || u.email === superEmail)
          .map(publicUser),
        invites: invites.map(({ token_hash: _hidden, ...invite }) => invite),
      });
    }

    if (path === '/api/admin/team/invites' && method === 'POST') {
      need('team.manage');
      const body = await readBody(request);
      const email = cleanEmail(body.email);
      if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
      if (email === superEmail || (await userByEmail(email)))
        throw new HttpError(409, 'This email already has an account.');
      const permissions = grantFor(actor, body.role, body.permissions);
      await guard(`admin-invite:${actor.id}`, 20);
      await db.update('admin_invites', { email: `eq.${email}`, used_at: 'is.null' }, { revoked: true });
      const token = newToken();
      const invite = await db.insert('admin_invites', {
        email,
        role: body.role,
        permissions,
        token_hash: sha(token),
        invited_by: actor.id,
        expires_at: iso(now() + INVITE_MS),
      });
      // The token sits after "#", so it never reaches server logs or Referer headers.
      const link = `${env.ADMIN_BASE_URL || url.origin}/admin#invite=${token}`;
      let emailed = true;
      try {
        await mail(email, `You're invited to the ${business.name} admin`, {
          heading: `You're invited to the ${business.name} admin`,
          lines: [
            `${actor.email} invited you as ${body.role}.`,
            'Open the link, choose a password, and confirm with the code we email you. The link expires in 7 days.',
          ],
          link,
          linkLabel: 'Accept invite',
        });
      } catch {
        emailed = false;
      }
      const { token_hash: _hidden, ...safe } = invite;
      // If email failed, the inviter can copy the link and send it another way.
      return json(201, { invite: safe, emailed, ...(emailed ? {} : { link }) });
    }

    const inviteMatch = path.match(/^\/api\/admin\/team\/invites\/([^/]+)$/);
    if (inviteMatch && method === 'DELETE') {
      need('team.manage');
      if (!UUID.test(inviteMatch[1])) throw new HttpError(400, 'Bad id.');
      await db.update('admin_invites', { id: `eq.${inviteMatch[1]}` }, { revoked: true });
      return json(200, { ok: true });
    }

    const userMatch = path.match(/^\/api\/admin\/team\/users\/([^/]+)$/);
    if (userMatch && method === 'PATCH') {
      need('team.manage');
      if (!UUID.test(userMatch[1])) throw new HttpError(400, 'Bad id.');
      const [target] = await db.select('admin_users', { id: `eq.${userMatch[1]}` });
      if (!target) return json(404, { error: 'Not found.' });
      if (target.role === 'superadmin') throw new HttpError(403, 'The superadmin cannot be changed here.');
      if (target.id === actor.id) throw new HttpError(403, 'You cannot change your own account.');
      // Only the superadmin can change another manager.
      if (actor.role !== 'superadmin' && permissionsOf(target).includes('team.manage'))
        throw new HttpError(403, 'Only the superadmin can change a team manager.');
      const body = await readBody(request);
      const patch = {};
      if (body.role !== undefined) {
        patch.permissions = grantFor(actor, body.role, body.permissions);
        patch.role = body.role;
      }
      if (body.active !== undefined) {
        if (typeof body.active !== 'boolean') throw new HttpError(400, 'Bad value.');
        patch.active = body.active;
      }
      if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to update.');
      const [row] = await db.update('admin_users', { id: `eq.${target.id}` }, patch);
      if (patch.active === false) await db.remove('admin_sessions', { user_id: `eq.${target.id}` });
      return json(200, { user: publicUser(row) });
    }

    return json(404, { error: 'Not found.' });
  }

  return async (request, ip = 'unknown') => {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    // Every admin address (/admin, /admin/board, /admin/request/<id>…) is the same page.
    if ((path === '/admin' || path.startsWith('/admin/')) && request.method === 'GET') return adminPage();
    if (!db || !superEmail || !superHash)
      return json(503, {
        error: plainPassword && plainPassword.length < 12
          ? 'ADMIN_PASSWORD must be at least 12 characters.'
          : 'Admin is not set up yet. Add SUPERADMIN_EMAIL, ADMIN_PASSWORD and the Supabase variables.',
      });
    try {
      return await route(request, ip, url, path);
    } catch (error) {
      if (error instanceof HttpError) return json(error.status, { error: error.message });
      console.error('[admin] Request failed', { errorType: error?.name || 'unknown' });
      return json(502, { error: 'The database could not be reached. Try again.' });
    }
  };
}
