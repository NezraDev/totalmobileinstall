import { randomBytes } from 'node:crypto';
import styles from './adminStyles.generated.mjs';

// Styling is Tailwind only. Classes here are compiled by `npm run build:admin-css`
// (server/admin.tw.css) and inlined under the page's CSP nonce.

const securityHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
};


// ---------- shared class lists (markup below and browser script as C) ----------
const ring = 'focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-royal/30';
const btn = `inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold transition duration-150 ease-out-expo active:translate-y-px ${ring} disabled:cursor-default disabled:opacity-55 disabled:active:translate-y-0 aria-busy:cursor-progress`;
const field = `block w-full min-h-11 rounded-lg border border-line-strong bg-white px-3.5 py-2 text-ink transition duration-150 placeholder:text-[#6b7394] hover:border-[#9aa3c2] focus:border-royal focus:outline-none focus:ring-3 focus:ring-royal/25`;
const C = {
  primary: `${btn} border-transparent bg-navy text-white shadow-[0_1px_0_rgb(255_255_255/0.12)_inset,0_6px_16px_-8px_rgb(1_26_130/0.7)] hover:bg-royal`,
  secondary: `${btn} border-line-strong bg-white text-ink hover:border-navy hover:text-navy`,
  danger: `${btn} border-transparent bg-signal text-white hover:bg-[#b00002]`,
  dangerSoft: `${btn} border-[#f0c4c4] bg-white text-[#a10002] hover:border-[#a10002] hover:bg-[#fff1f1]`,
  small: 'min-h-9 px-3',
  input: field,
  select: `${field} appearance-none pr-9`,
  textarea: `${field} min-h-[88px] resize-y leading-snug`,
  label: 'mb-1.5 block text-[13px] font-semibold text-ink-2',
  alert: 'mt-4 rounded-lg bg-[#fff1f1] px-3.5 py-2.5 text-sm text-[#8a0002] empty:hidden',
  alertInfo: 'mt-4 rounded-lg bg-[#eef1ff] px-3.5 py-2.5 text-sm text-navy empty:hidden',
  alertOk: 'mt-4 rounded-lg bg-[#e5f6ec] px-3.5 py-2.5 text-sm text-[#0b6b34] empty:hidden',
  pill: 'inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold capitalize before:size-1.5 before:rounded-full before:bg-current',
  status: {
    new: 'bg-[#e7ebff] text-royal',
    contacted: 'bg-[#fff1d1] text-[#7a4b00]',
    booked: 'bg-[#ddf4e6] text-[#0b6b34]',
    closed: 'bg-[#eceef3] text-[#474d66]',
    spam: 'bg-[#fde4e4] text-[#a10002]',
    active: 'bg-[#ddf4e6] text-[#0b6b34]',
    off: 'bg-[#eceef3] text-[#474d66]',
  },
  bar: {
    new: 'bg-royal',
    contacted: 'bg-[#e0a21a]',
    booked: 'bg-[#16a058]',
    closed: 'bg-[#9aa0b8]',
    spam: 'bg-signal',
  },
  role: 'inline-flex h-[22px] items-center rounded-full px-2 text-xs font-semibold capitalize',
  roleSuper: 'bg-[linear-gradient(135deg,#010b3d,#011bca)] text-white',
  roleOther: 'bg-[#eef1ff] text-navy',
  main: 'block truncate font-semibold',
  sub: 'mt-0.5 block truncate text-[13px] text-muted',
  card: 'rounded-2xl border border-line bg-white shadow-panel',
  table: 'overflow-hidden rounded-2xl border border-line bg-white shadow-panel',
  rqRow: `grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-[#f7f8fd] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-royal/30 group-data-[compact=true]:py-2 lg:min-h-16 lg:grid-cols-[118px_minmax(160px,1.3fr)_minmax(200px,1.7fr)_minmax(130px,1fr)_150px_28px] lg:gap-4 lg:px-5 lg:py-2.5 lg:group-data-[compact=true]:min-h-11 lg:group-data-[compact=true]:py-1`,
  rqOpen: 'bg-[#f4f6ff]',
  cStatus: 'col-span-2 lg:col-span-1',
  cName: 'col-start-1 row-start-1 min-w-0 lg:col-start-auto lg:row-start-auto',
  cWide: 'col-span-2 min-w-0 lg:col-span-1',
  cTime: 'hidden lg:block',
  chev: 'col-start-2 row-start-1 text-muted transition-transform duration-200 lg:col-start-auto lg:row-start-auto',
  detail: 'grid animate-rise gap-7 border-t border-line bg-[#fbfcff] p-4 motion-reduce:animate-none lg:grid-cols-[minmax(0,1fr)_minmax(280px,380px)] lg:px-5 lg:pt-5 lg:pb-6',
  facts: 'm-0 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-x-6 gap-y-3.5',
  dt: 'text-xs font-semibold text-muted',
  dd: 'mt-0.5 ml-0 [overflow-wrap:anywhere]',
  contact: 'inline-flex items-center gap-1.5 font-semibold text-royal underline underline-offset-3 hover:text-navy',
  message: 'mt-4.5 max-w-[70ch] rounded-lg border border-line bg-white px-3.5 py-3 whitespace-pre-wrap',
  flag: 'inline-flex h-5 items-center rounded px-2 text-xs font-semibold bg-[#fde4e4] text-[#a10002]',
  saved: 'text-[13px] text-muted',
  savedOk: 'text-[13px] text-[#0b6b34]',
  savedBad: 'text-[13px] text-[#a10002]',
  empty: 'px-6 py-14 text-center',
  emptyTitle: 'text-base font-semibold',
  emptyText: 'mx-auto mt-1.5 max-w-[46ch] text-sm text-muted',
  skel: 'grid grid-cols-[118px_1.3fr_1.7fr_1fr_150px] items-center gap-4 border-b border-line p-5',
  skelBar: 'h-3 animate-shine rounded-md bg-[linear-gradient(90deg,#eceff6_0,#f6f7fb_50%,#eceff6_100%)] bg-size-[200%_100%] motion-reduce:animate-none',
  member: 'grid items-center gap-2 border-b border-line p-4 last:border-b-0 lg:min-h-[68px] lg:grid-cols-[minmax(200px,1.4fr)_minmax(170px,1fr)_110px_150px_minmax(250px,1.3fr)] lg:gap-4 lg:px-5 lg:py-3',
  memberActions: 'flex flex-wrap items-center gap-2 lg:justify-end',
  memberNote: 'text-[13px] text-muted lg:text-right',
  perms: 'mt-3.5 flex flex-wrap gap-x-5 gap-y-2 lg:col-span-full',
  permLabel: 'inline-flex cursor-pointer items-center gap-2 text-sm has-disabled:cursor-default has-disabled:text-[#8a90aa]',
  check: 'size-4 accent-navy',
  labelSm: 'text-xs font-semibold text-muted lg:hidden',
  inviteItem: 'grid items-center gap-2 border-b border-line p-4 last:border-b-0 lg:grid-cols-[minmax(200px,1.4fr)_1fr_1fr_auto] lg:gap-4 lg:px-5 lg:py-3.5',
  copy: 'mt-2.5 rounded-lg bg-[#fff7dc] px-3 py-2.5 text-[13px] break-all',
  selectWrap: 'relative block',
  selectIcon: 'pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-2',
  navItem: `group/nav flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-[#b9c2ee] transition-colors duration-150 hover:bg-white/6 hover:text-white focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-white/30 aria-[current=page]:bg-white/10 aria-[current=page]:text-white aria-[current=page]:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]`,
  navDot: 'size-2 shrink-0 rounded-full',
  navCount: 'ml-auto min-w-6 rounded-full bg-white/8 px-1.5 text-center text-xs font-semibold text-[#c7cff5] group-aria-[current=page]/nav:bg-white/16 group-aria-[current=page]/nav:text-white',
  navCountHot: 'ml-auto min-w-6 rounded-full bg-signal px-1.5 text-center text-xs font-semibold text-white',
  stat: `group/stat flex cursor-pointer flex-col gap-4 rounded-2xl border border-line bg-white p-5 text-left shadow-panel transition duration-200 ease-out-expo hover:-translate-y-0.5 hover:border-[#b7c1f5] ${ring}`,
  statIcon: 'grid size-10 place-items-center rounded-xl',
  attention: `flex w-full cursor-pointer items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#f7f8fd] ${ring} focus-visible:ring-inset`,
  avatar: 'grid size-9 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#011bca,#010b3d)] font-display text-sm font-semibold text-white',
  menuItem: `flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-ink-2 transition-colors hover:bg-canvas hover:text-ink ${ring}`,
  inboxItem: `flex w-full cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-canvas ${ring}`,
  calDay: 'flex min-h-[64px] cursor-pointer flex-col gap-1 border-r border-b border-line p-1.5 text-left transition-colors hover:bg-[#f7f8fd] focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-royal/30 aria-pressed:bg-[#eef1ff] sm:min-h-[104px] sm:p-2 [&:nth-child(7n)]:border-r-0',
  calDayOut: 'bg-[#fafbfd] text-[#a3aabb]',
  calNum: 'grid size-7 place-items-center rounded-full text-[13px] font-semibold tabular-nums',
  calToday: 'bg-navy text-white',
  calChip: 'hidden truncate rounded px-1.5 py-0.5 text-left text-xs font-medium sm:block',
  calChipReq: 'bg-[#fff1d1] text-[#7a4b00]',
  calChipOk: 'bg-[#ddf4e6] text-[#0b6b34]',
  calDot: 'size-1.5 rounded-full sm:hidden',
  agendaItem: `flex w-full cursor-pointer items-center gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#f7f8fd] ${ring} focus-visible:ring-inset`,
  calClosed: 'bg-[#f6f7fa] text-[#8a90aa]',
  bCol: 'flex min-w-0 flex-col rounded-2xl bg-[#eef1f8] transition-shadow',
  bColOver: 'ring-2 ring-royal ring-offset-2 ring-offset-canvas',
  bCard: `group relative block w-full cursor-pointer select-none rounded-xl border border-line bg-white p-3 text-left shadow-[0_1px_2px_rgb(10_20_70/0.06)] transition-[box-shadow,border-color,opacity] hover:border-[#b9c2e3] hover:shadow-[0_6px_16px_-8px_rgb(10_20_70/0.35)] ${ring}`,
  bCardDrag: 'cursor-grab active:cursor-grabbing',
  bGhost: 'pointer-events-none fixed top-0 left-0 z-[60] rotate-2 rounded-xl border border-royal bg-white p-3 shadow-[0_18px_40px_-12px_rgb(10_20_70/0.5)]',
  bMove: 'h-8 w-full min-w-0 cursor-pointer appearance-none rounded-md border border-transparent bg-transparent pr-6 pl-2 text-xs font-semibold text-muted hover:border-line focus:border-royal focus:outline-none',
  schedRow: 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:gap-3',
  schedDay: `inline-flex h-10 min-w-[3.25rem] cursor-pointer items-center justify-center rounded-lg border border-line-strong bg-white px-3 text-sm font-semibold text-ink-2 transition-colors hover:border-navy has-checked:border-navy has-checked:bg-navy has-checked:text-white has-focus-visible:ring-3 has-focus-visible:ring-royal/30 has-disabled:cursor-default has-disabled:opacity-60`,
  schedChip: 'inline-flex h-8 items-center gap-1 rounded-full border border-line bg-[#f8f9fc] pr-1 pl-3 text-[13px] font-medium',
  schedChipX: `grid size-10 sm:size-8 cursor-pointer place-items-center rounded-full text-muted hover:bg-[#fde4e4] hover:text-[#a10002] ${ring}`,
  schedIconBtn: `grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border border-line-strong bg-white text-muted transition-colors hover:border-[#a10002] hover:text-[#a10002] disabled:cursor-default disabled:opacity-40 ${ring}`,
  schedH: 'text-sm font-semibold text-ink',
  schedHint: 'mt-0.5 text-[13px] text-muted',
  toast: 'pointer-events-auto flex animate-rise items-center gap-3 rounded-xl bg-night px-4 py-3 text-sm text-white shadow-pop motion-reduce:animate-none',
  toastBad: 'pointer-events-auto flex animate-rise items-center gap-3 rounded-xl bg-[#a10002] px-4 py-3 text-sm text-white shadow-pop motion-reduce:animate-none',
};

const svg = (d, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  chev: svg('<path d="m6 9 6 6 6-6"/>', 16),
  phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', 16),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
  logout: svg('<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/>'),
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  inbox: svg('<path d="M4 13h4l2 3h4l2-3h4"/><path d="M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>', 20),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>', 20),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 16),
  alert: svg('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>'),
  board: svg('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>'),
  jobs: svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>'),
  bolt: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  eye: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: svg('<path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m3 3 18 18"/>'),
  shield: svg('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
};

// The landscape logo on a white card (logo-landscape-*.webp are resized copies of logo.png).
const logo = (size = 'w-[200px] sm:w-[240px]', pad = 'rounded-xl px-4 py-3') =>
  `<span class="inline-flex shrink-0 bg-white shadow-[0_10px_30px_-12px_rgb(1_11_61/0.55)] ${pad}"><img src="/images/brand/logo-landscape-360.webp" srcset="/images/brand/logo-landscape-360.webp 1x, /images/brand/logo-landscape-720.webp 2x" alt="Total Mobile Install, auto glass repair" width="360" height="59" class="block h-auto ${size}"></span>`;

const label = (text, control, hint = '') =>
  `<label class="mb-4 block"><span class="${C.label}">${text}</span>${control}${hint ? `<p class="mt-1.5 text-[13px] text-muted">${hint}</p>` : ''}</label>`;
const linkBtn = 'cursor-pointer text-sm font-semibold text-royal underline-offset-3 hover:text-navy hover:underline';
const codeInput = `${C.input} text-center font-display text-2xl font-semibold tracking-[.4em]`;
const sectionLabel = 'px-3 pt-6 pb-2 text-[11px] font-semibold tracking-[0.14em] text-[#7f8bc4] uppercase';
const toggle = 'relative h-6 w-11 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-navy peer-focus-visible:ring-3 peer-focus-visible:ring-royal/30 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5';

const authForm = 'w-full';
const authTitle = 'text-center font-display text-[26px] font-semibold tracking-[-0.02em]';
const lede = 'mt-2 mb-8 text-center text-muted';

const body = `
<div class="grid min-h-dvh place-items-center bg-canvas" id="boot" role="status" aria-live="polite">
<div class="flex flex-col items-center"><span class="size-6 animate-spin rounded-full border-2 border-line-strong border-t-navy motion-reduce:animate-none" aria-hidden="true"></span><span class="sr-only">Loading the admin</span></div>
</div>
<div hidden class="grid min-h-dvh place-items-center bg-canvas px-4 py-10 sm:px-6" id="auth">
<main class="w-full max-w-[440px] animate-rise motion-reduce:animate-none">
<h1 class="sr-only">Total Mobile Install team admin</h1>
<div class="rounded-2xl border border-line bg-white px-6 pt-8 pb-7 shadow-panel sm:px-10 sm:pt-10 sm:pb-9">
<img src="/images/brand/logo-landscape-360.webp" srcset="/images/brand/logo-landscape-360.webp 1x, /images/brand/logo-landscape-720.webp 2x" alt="Total Mobile Install, auto glass repair" width="360" height="59" class="mx-auto mb-8 block h-auto w-[220px]">

<form class="${authForm}" id="v-login" hidden novalidate>
<h2 class="${authTitle}">Welcome back</h2>
<p class="${lede}">Sign in to manage service requests and your team.</p>
${label('Email', `<input class="${C.input}" id="login-email" type="email" autocomplete="username" placeholder="you@example.com" required>`)}
<div class="mb-4"><div class="mb-1.5 flex items-center justify-between"><label for="login-password" class="text-[13px] font-semibold text-ink-2">Password</label><button type="button" class="${linkBtn} text-[13px]" id="to-forgot">Forgot password?</button></div><span class="relative block"><input class="${C.input} pr-12" id="login-password" type="password" autocomplete="current-password" required><button type="button" class="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink ${ring}" data-reveal="login-password" aria-label="Show password" aria-pressed="false">${ICON.eye}</button></span></div>
<label class="mb-2 inline-flex cursor-pointer items-center gap-2.5 text-sm text-ink-2"><input type="checkbox" id="login-remember" class="${C.check}"><span>Remember me for 30 days</span></label>
<button class="${C.primary} mt-2 min-h-12 w-full text-[15px]" type="submit">Sign in</button>
<p class="${C.alert}" id="login-error" role="alert"></p>
<p class="mt-8 flex items-center justify-center gap-2 text-[13px] text-muted">${svg('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>', 16)} Private area for the Total Mobile Install team.</p>
</form>

<form class="${authForm}" id="v-forgot" hidden novalidate>
<h2 class="${authTitle}">Reset your password</h2>
<div id="forgot-step1">
<p class="${lede}">Enter your admin email and we'll send you a 6-digit code.</p>
${label('Email', `<input class="${C.input}" id="forgot-email" type="email" autocomplete="username">`)}
<button type="button" class="${C.primary} min-h-12 w-full" id="forgot-send">Email me a code</button>
</div>
<div id="forgot-step2" hidden>
<p class="${lede}">If this email has an admin account, a code is on its way. It expires in 10 minutes.</p>
${label('6-digit code', `<input class="${codeInput}" id="forgot-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6">`)}
${label('New password', `<input class="${C.input}" id="forgot-password" type="password" autocomplete="new-password">`, 'At least 12 characters.')}
<button type="button" class="${C.primary} min-h-12 w-full" id="forgot-reset">Set new password</button>
</div>
<button type="button" class="${linkBtn} mt-6" id="forgot-back">Back to sign in</button>
<p class="${C.alert}" id="forgot-error" role="alert"></p>
</form>

<form class="${authForm}" id="v-invite" hidden novalidate>
<h2 class="${authTitle}">Create your admin account</h2>
<p class="${lede}" id="invite-for"></p>
<div id="invite-step1">
${label('Password', `<input class="${C.input}" id="invite-password" type="password" autocomplete="new-password">`, 'At least 12 characters.')}
${label('Confirm password', `<input class="${C.input}" id="invite-confirm" type="password" autocomplete="new-password">`)}
<button type="button" class="${C.primary} min-h-12 w-full" id="invite-accept">Continue</button>
</div>
<div id="invite-step2" hidden>
<p class="mb-4 text-[13px] text-muted">We emailed you a 6-digit code. It expires in 10 minutes.</p>
${label('6-digit code', `<input class="${codeInput}" id="invite-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6">`)}
<button type="button" class="${C.primary} min-h-12 w-full" id="invite-verify">Create account</button>
<div class="mt-3"><button type="button" class="${linkBtn}" id="invite-resend">Send a new code</button></div>
</div>
<p class="${C.alert}" id="invite-error" role="alert"></p>
</form>
</div>
</main>
</div>

<div id="v-app" class="min-h-dvh lg:pl-[272px]" hidden>
<aside id="sidebar" data-open="false" class="fixed inset-y-0 left-0 z-40 flex w-[272px] -translate-x-full flex-col bg-[linear-gradient(180deg,#010b3d_0%,#021052_100%)] text-white shadow-pop transition-transform duration-300 ease-out-expo data-[open=true]:translate-x-0 lg:translate-x-0 lg:shadow-none motion-reduce:transition-none" aria-label="Admin navigation">
<div class="flex h-[88px] shrink-0 items-center justify-between gap-2 px-4">${logo('w-[170px] lg:w-[208px]', 'rounded-lg px-3 py-2.5')}<button class="grid size-9 cursor-pointer place-items-center rounded-lg text-[#c7cff5] hover:bg-white/10 lg:hidden ${ring}" id="nav-close" aria-label="Close menu">${ICON.close}</button></div>
<nav class="flex-1 overflow-y-auto px-3 pb-4">
<p class="${sectionLabel} pt-3">Workspace</p>
<button class="${C.navItem}" data-nav="overview" id="nav-overview">${ICON.grid}<span>Overview</span></button>
<button class="${C.navItem}" data-nav="board" id="nav-board">${ICON.board}<span>Board</span></button>
<button class="${C.navItem}" data-nav="requests" data-status="" id="nav-requests">${ICON.inbox}<span>All requests</span><span class="${C.navCount}" data-count="total" hidden></span></button>
<button class="${C.navItem}" data-nav="calendar" id="nav-calendar">${ICON.calendar}<span>Calendar</span></button>
<button class="${C.navItem}" data-nav="jobs" id="nav-jobs">${ICON.jobs}<span>Jobs</span></button>
<p class="${sectionLabel}" id="nav-status-title">By status</p>
<div id="nav-statuses"></div>
<div id="nav-admin">
<p class="${sectionLabel}">Administration</p>
<button class="${C.navItem}" data-nav="team" id="tab-team" hidden>${ICON.users}<span>Team</span></button>
</div>
<p class="${sectionLabel}">Account</p>
<button class="${C.navItem}" data-nav="profile" id="nav-profile">${ICON.user}<span>Profile</span></button>
<button class="${C.navItem}" data-nav="settings" id="nav-settings">${ICON.settings}<span>Settings</span></button>
</nav>
<p class="m-3 rounded-xl bg-white/6 p-3.5 text-[13px] leading-snug text-[#c7cff5]">Requests are not confirmed appointments until the team confirms them with the customer.</p>
</aside>
<div id="scrim" class="fixed inset-0 z-30 bg-night/55 backdrop-blur-[2px] lg:hidden" hidden></div>

<header class="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur-md">
<div class="flex h-[72px] items-center gap-3 px-4 sm:px-6 lg:px-8">
<button class="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-ink-2 hover:bg-canvas lg:hidden ${ring}" id="nav-open" aria-label="Open menu" aria-controls="sidebar">${ICON.menu}</button>
<div class="min-w-0"><h1 class="truncate font-display text-lg font-semibold sm:text-xl" id="page-title">Overview</h1><p class="hidden truncate text-[13px] text-muted sm:block" id="page-sub"></p></div>
<div class="ml-auto flex items-center gap-1 sm:gap-2">
<label class="relative hidden xl:block" id="search-wrap"><span class="sr-only">Search requests</span><span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted">${ICON.search}</span><input class="${C.input} min-h-10 w-56 rounded-full border-transparent bg-canvas pl-10 xl:w-80" id="search" type="search" placeholder="Search name, phone, vehicle" autocomplete="off"></label>
<button class="grid size-10 cursor-pointer place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink ${ring}" id="refresh" aria-label="Refresh">${ICON.refresh}</button>
<button class="relative grid size-10 cursor-pointer place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink ${ring}" id="cal-btn" type="button" aria-label="Calendar" title="Calendar">${ICON.calendar}</button>
<div class="relative">
<button class="relative grid size-10 cursor-pointer place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink ${ring}" id="inbox-btn" aria-haspopup="true" aria-expanded="false" aria-controls="inbox" aria-label="New requests">${ICON.mail}<span class="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-signal px-1 text-[11px] font-semibold text-white ring-2 ring-white" id="inbox-badge" hidden></span></button>
<div class="absolute right-0 z-30 mt-2 w-[min(360px,calc(100vw-2rem))] origin-top-right animate-pop rounded-2xl border border-line bg-white p-2 shadow-pop motion-reduce:animate-none" id="inbox" hidden>
<div class="flex items-center justify-between px-3 pt-2 pb-1"><p class="font-display text-[15px] font-semibold">New requests</p><span class="text-[13px] text-muted" id="inbox-count"></span></div>
<div id="inbox-list" class="max-h-[360px] overflow-y-auto"></div>
<div class="mt-1 border-t border-line pt-1"><button class="${C.menuItem} justify-center text-royal" id="inbox-all">View all new requests</button></div>
</div>
</div>
<div class="relative">
<button class="flex cursor-pointer items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-canvas sm:pr-2.5 ${ring}" id="profile-btn" aria-haspopup="true" aria-expanded="false" aria-controls="profile-menu"><span class="${C.avatar}" id="avatar"></span><span class="hidden text-left sm:block"><span class="block max-w-36 truncate text-[13px] font-semibold leading-tight" id="profile-name"></span><span class="block text-xs leading-tight text-muted capitalize" id="profile-role"></span></span><span class="hidden text-muted sm:block">${ICON.chev}</span><span class="sr-only">Account menu</span></button>
<div class="absolute right-0 z-30 mt-2 w-64 origin-top-right animate-pop rounded-2xl border border-line bg-white p-2 shadow-pop motion-reduce:animate-none" id="profile-menu" hidden>
<div class="flex items-center gap-3 border-b border-line px-3 pt-2 pb-3" id="who"></div>
<div class="pt-1.5">
<button class="${C.menuItem}" data-nav="profile">${ICON.user}<span>Profile</span></button>
<button class="${C.menuItem}" data-nav="settings">${ICON.settings}<span>Settings</span></button>
<button class="${C.menuItem} text-[#a10002] hover:bg-[#fff1f1] hover:text-[#a10002]" id="logout">${ICON.logout}<span>Sign out</span></button>
</div>
</div>
</div>
</div>
</div>
</header>

<main class="mx-auto max-w-[1320px] px-4 pt-6 pb-16 sm:px-6 lg:px-8 lg:pt-8">

<section id="p-overview" hidden>
<div class="mb-7"><h2 class="font-display text-2xl font-semibold tracking-[-0.02em] sm:text-[28px]" id="greeting"></h2><p class="mt-1 text-sm text-muted" id="today"></p></div>
<div id="overview-locked" hidden></div>
<div id="overview-body">
<div class="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" id="stats"></div>
<div class="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
<div class="${C.card} overflow-hidden"><div class="flex items-center justify-between gap-3 px-5 pt-5 pb-4"><div><h3 class="font-display text-base font-semibold">Needs attention</h3><p class="text-[13px] text-muted">Newest requests still marked New.</p></div><button class="${C.secondary} ${C.small}" data-goto="new">View all</button></div><div class="divide-y divide-line border-t border-line" id="attention"></div></div>
<div class="${C.card} p-5"><h3 class="font-display text-base font-semibold">Pipeline</h3><p class="text-[13px] text-muted">Where every request stands.</p><div class="mt-5 flex h-3 overflow-hidden rounded-full bg-canvas" id="pipeline-bar"></div><ul class="mt-4 space-y-0.5" id="pipeline"></ul></div>
</div>
<div class="${C.card} mt-6 overflow-hidden" id="leads-card" hidden><div class="px-5 pt-5 pb-4"><h3 class="font-display text-base font-semibold">Didn't finish</h3><p class="text-[13px] text-muted">Started the request form and left after giving a name and phone. Call them while they're still interested.</p></div><div class="divide-y divide-line border-t border-line" id="leads"></div></div>
<div class="mt-6 grid gap-6 xl:grid-cols-2">
<div class="${C.card} p-5"><h3 class="font-display text-base font-semibold">Quotes</h3><p class="text-[13px] text-muted">Quotes sent from this page, all time.</p><div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" id="quote-stats"></div><p class="mt-4 text-sm text-muted" id="quote-value"></p></div>
<div class="${C.card} p-5"><h3 class="font-display text-base font-semibold">How customers found you</h3><p class="text-[13px] text-muted">From the optional question on the request form.</p><ul class="mt-4 space-y-3" id="sources"></ul></div>
</div>
</div>
</section>

<section id="p-board" hidden>
<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
<label class="relative block w-full sm:w-80"><span class="sr-only">Filter cards</span><span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted">${ICON.search}</span><input class="${C.input} pl-10" type="search" id="board-q" placeholder="Filter by name, phone, vehicle, area" autocomplete="off"></label>
<p class="text-[13px] text-muted" id="board-hint"></p>
</div>
<p class="${C.alert} mt-0 mb-3" id="board-error" role="alert"></p>
<div class="sticky top-[72px] z-10 -mx-4 mb-3 border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 lg:hidden"><div class="grid grid-cols-4 gap-1 rounded-xl bg-[#e6eaf4] p-1" id="board-tabs" role="tablist" aria-label="Board status"></div></div>
<div class="grid gap-3 pb-4 lg:grid-cols-4" id="board" aria-busy="true"></div>
<p class="sr-only" id="board-live" aria-live="assertive"></p>
</section>

<section id="p-jobs" hidden>
<div class="mb-4 flex flex-wrap items-end justify-between gap-3">
<label class="w-full sm:w-64"><span class="${C.label}">Technician</span><span class="${C.selectWrap}"><select class="${C.select}" id="jobs-tech"></select><span class="${C.selectIcon}">${ICON.chev}</span></span></label>
<div class="flex flex-wrap items-center gap-2">
<button class="${C.secondary} ${C.small} px-2.5" id="jobs-prev" aria-label="Previous day"><span class="rotate-90">${ICON.chev}</span></button>
<button class="${C.secondary} ${C.small}" id="jobs-today">Today</button>
<button class="${C.secondary} ${C.small}" id="jobs-tomorrow">Tomorrow</button>
<button class="${C.secondary} ${C.small} px-2.5" id="jobs-next" aria-label="Next day"><span class="-rotate-90">${ICON.chev}</span></button>
</div>
</div>
<h2 class="mb-3 font-display text-lg font-semibold" id="jobs-title" aria-live="polite"></h2>
<p class="${C.alert} mt-0 mb-3" id="jobs-error" role="alert"></p>
<div class="grid gap-3" id="jobs-list"></div>
</section>

<section id="p-calendar" hidden>
<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
<div class="flex items-center gap-2">
<button class="${C.secondary} ${C.small} px-2.5" id="cal-prev" aria-label="Previous month"><span class="rotate-90">${ICON.chev}</span></button>
<h2 class="min-w-44 text-center font-display text-lg font-semibold" id="cal-title" aria-live="polite"></h2>
<button class="${C.secondary} ${C.small} px-2.5" id="cal-next" aria-label="Next month"><span class="-rotate-90">${ICON.chev}</span></button>
<button class="${C.secondary} ${C.small}" id="cal-today">Today</button>
<button class="${C.secondary} ${C.small}" id="cal-schedule">${ICON.settings}<span>Booking schedule</span></button>
<button class="${C.secondary} ${C.small}" id="cal-remind" hidden>${ICON.mail}<span>Send tomorrow's reminders</span></button>
</div>
<div class="flex items-center gap-4 text-[13px] text-muted"><span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-[#f5c451]"></span>Requested</span><span class="inline-flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-[#16a058]"></span>Confirmed (booked)</span></div>
</div>
<p class="${C.alert} mt-0 mb-3" id="cal-error" role="alert"></p>
<div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
<div class="${C.table}">
<div class="grid grid-cols-7 border-b border-line bg-[#f8f9fc] text-center text-xs font-semibold text-muted" aria-hidden="true"><span class="py-2.5">Sun</span><span class="py-2.5">Mon</span><span class="py-2.5">Tue</span><span class="py-2.5">Wed</span><span class="py-2.5">Thu</span><span class="py-2.5">Fri</span><span class="py-2.5">Sat</span></div>
<div class="grid grid-cols-7" id="cal-grid"></div>
</div>
<div class="${C.card} self-start overflow-hidden">
<div class="border-b border-line px-5 pt-5 pb-4"><h3 class="font-display text-base font-semibold" id="agenda-title"></h3><p class="text-[13px] text-muted" id="agenda-sub"></p></div>
<div class="divide-y divide-line" id="agenda"></div>
</div>
</div>
</section>

<section id="p-requests" hidden>
<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
<label class="relative w-full xl:hidden"><span class="sr-only">Search requests</span><span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted">${ICON.search}</span><input class="${C.input} rounded-full pl-10" id="search-mobile" type="search" placeholder="Search name, phone, vehicle" autocomplete="off"></label>
<span class="text-sm text-muted" id="count" aria-live="polite"></span>
</div>
<p class="${C.alert} mt-0 mb-3" id="app-error" role="alert"></p>
<div class="${C.table}">
<div class="hidden min-h-11 grid-cols-[118px_minmax(160px,1.3fr)_minmax(200px,1.7fr)_minmax(130px,1fr)_150px_28px] items-center gap-4 border-b border-line bg-[#f8f9fc] px-5 text-xs font-semibold text-muted lg:grid" aria-hidden="true"><span>Status</span><span>Customer</span><span>Service and vehicle</span><span>Location</span><span>Received</span><span></span></div>
<div id="list" class="group" data-compact="false"></div>
</div>
<div class="mt-4 flex items-center justify-between gap-3"><button class="${C.secondary}" id="prev">Previous</button><span class="text-sm text-muted" id="page-label"></span><button class="${C.secondary}" id="next">Next</button></div>
</section>

<section id="p-team" hidden>
<form class="${C.card} mb-7 p-5 sm:p-6" id="invite-form" novalidate>
<h2 class="font-display text-lg font-semibold">Invite someone</h2>
<p class="mt-1 mb-5 text-sm text-muted">They get an email link, choose a password, and confirm with a code. The link works for 7 days.</p>
<div class="grid gap-2.5 lg:grid-cols-[minmax(220px,1fr)_190px_auto]">
<input class="${C.input}" id="new-email" type="email" placeholder="name@example.com" aria-label="Email to invite" required>
<span class="${C.selectWrap}"><select class="${C.select}" id="new-role" aria-label="Role"></select><span class="${C.selectIcon}">${ICON.chev}</span></span>
<button class="${C.primary}" type="submit">Send invite</button>
</div>
<p class="mt-2 text-[13px] text-muted" id="role-help"></p>
<div class="${C.perms}" id="new-perms" hidden></div>
<div class="${C.alertOk}" id="invite-note" role="status"></div>
</form>
<p class="${C.alert} mt-0 mb-3" id="team-error" role="alert"></p>
<h2 class="mb-3 flex items-baseline gap-2.5 font-display text-base font-semibold">Accounts <span class="font-sans text-[13px] font-semibold text-muted" id="users-count"></span></h2>
<div class="${C.table} mb-8">
<div class="hidden min-h-11 grid-cols-[minmax(200px,1.4fr)_minmax(170px,1fr)_110px_150px_minmax(250px,1.3fr)] items-center gap-4 border-b border-line bg-[#f8f9fc] px-5 text-xs font-semibold text-muted lg:grid" aria-hidden="true"><span>Account</span><span>Access</span><span>Status</span><span>Last sign-in</span><span></span></div>
<div id="users"></div>
</div>
<h2 class="mb-3 flex items-baseline gap-2.5 font-display text-base font-semibold">Pending invites <span class="font-sans text-[13px] font-semibold text-muted" id="invites-count"></span></h2>
<div class="${C.table}"><div id="invites"></div></div>
</section>

<section id="p-profile" hidden>
<div class="grid gap-6 xl:grid-cols-2">
<div class="${C.card} overflow-hidden">
<div class="h-24 bg-[linear-gradient(120deg,#010b3d,#011bca)]"></div>
<div class="px-6 pb-6">
<div class="-mt-9 grid size-[72px] place-items-center rounded-full bg-[linear-gradient(135deg,#011bca,#010b3d)] font-display text-2xl font-semibold text-white ring-4 ring-white" id="profile-avatar"></div>
<h2 class="mt-3 font-display text-xl font-semibold [overflow-wrap:anywhere]" id="profile-email"></h2>
<div class="mt-2" id="profile-chip"></div>
<dl class="mt-6 grid gap-4 sm:grid-cols-2">
<div><dt class="${C.dt}">Member since</dt><dd class="${C.dd}" id="profile-since"></dd></div>
<div><dt class="${C.dt}">Last sign-in</dt><dd class="${C.dd}" id="profile-last"></dd></div>
<div class="sm:col-span-2"><dt class="${C.dt}">Access</dt><dd class="${C.dd} mt-2 flex flex-wrap gap-2" id="profile-perms"></dd></div>
</dl>
</div>
</div>
<form class="${C.card} p-6" id="password-form" novalidate>
<h2 class="font-display text-lg font-semibold">Change password</h2>
<p class="mt-1 mb-5 text-sm text-muted" id="password-help"></p>
<div id="password-fields">
${label('Current password', `<input class="${C.input}" id="pw-current" type="password" autocomplete="current-password">`)}
${label('New password', `<input class="${C.input}" id="pw-new" type="password" autocomplete="new-password">`, 'At least 12 characters.')}
${label('Confirm new password', `<input class="${C.input}" id="pw-confirm" type="password" autocomplete="new-password">`)}
<button class="${C.primary}" type="submit">Update password</button>
</div>
<p class="${C.alert}" id="password-error" role="alert"></p>
</form>
</div>
</section>

<section id="p-settings" hidden>
<div class="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[13rem_minmax(0,1fr)] xl:gap-6">
<nav class="sticky top-[72px] z-10 -mx-4 min-w-0 border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur-md sm:-mx-6 sm:px-6 xl:top-[88px] xl:mx-0 xl:self-start xl:border-0 xl:bg-transparent xl:p-0 xl:backdrop-blur-none" aria-label="Settings sections">
<div class="flex snap-x gap-1.5 overflow-x-auto [scrollbar-width:none] xl:flex-col xl:gap-0.5 xl:overflow-visible" id="set-nav">
<p class="hidden px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-[0.12em] text-muted uppercase xl:block">Business</p>
<button type="button" class="set-link" data-target="schedule-card">Booking schedule</button>
<button type="button" class="set-link" data-target="tech-card">Technicians</button>
<button type="button" class="set-link" data-target="price-card">Price book</button>
<p class="hidden px-3 pt-4 pb-1.5 text-[11px] font-semibold tracking-[0.12em] text-muted uppercase xl:block">Just for you</p>
<button type="button" class="set-link" data-target="display-card">Display</button>
<button type="button" class="set-link" data-target="security-card">Security</button>
</div>
</nav>
<div class="min-w-0">
<div id="set-business">
<div class="mb-4 flex items-end justify-between gap-3 border-b border-line pb-3"><div><h2 class="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">Business</h2><p class="mt-1 text-sm text-muted">Shared with the whole team and the website. Changes apply for everyone.</p></div></div>
<div class="${C.card} mb-6 scroll-mt-[136px] p-4 sm:p-6 xl:scroll-mt-[88px]" id="schedule-card">
<div class="flex flex-wrap items-start justify-between gap-3">
<div><h2 class="font-display text-lg font-semibold">Booking schedule</h2>
<p class="mt-1 max-w-[62ch] text-sm text-muted">What customers can pick in the website's appointment calendar. Saved changes show on the website straight away. Times are New Orleans time; each window takes one job.</p></div>
<p class="rounded-lg bg-[#eef1ff] px-3 py-2 text-[13px] text-navy" id="sched-preview" aria-live="polite"></p>
</div>
<p class="${C.alertInfo}" id="sched-readonly" hidden>Only the owner, or someone with “Edit booking schedule”, can change these.</p>
<div class="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
<fieldset class="min-w-0">
<legend class="${C.schedH}">Time windows</legend>
<p class="${C.schedHint}">Up to 8. Changing a window's times doesn't move bookings already made; they keep their time.</p>
<div class="mt-4 grid gap-3" id="sched-windows"></div>
<button type="button" class="${C.secondary} ${C.small} mt-3" id="sched-add">+ Add window</button>
</fieldset>
<div class="grid content-start gap-7">
<fieldset>
<legend class="${C.schedH}">Working days</legend>
<p class="${C.schedHint}">Customers can only book these days.</p>
<div class="mt-3 flex flex-wrap gap-2" id="sched-days"></div>
</fieldset>
<div class="grid gap-4 sm:grid-cols-2">
<label><span class="${C.label}">Book up to (days ahead)</span><input class="${C.input}" type="number" inputmode="numeric" min="1" max="180" step="1" id="sched-ahead"></label>
<label><span class="${C.label}">Same-day notice (hours)</span><input class="${C.input}" type="number" inputmode="numeric" min="0" max="72" step="1" id="sched-lead"></label>
</div>
<fieldset>
<legend class="${C.schedH}">Closed dates</legend>
<p class="${C.schedHint}">Holidays or days the crew is off. No bookings on these dates.</p>
<div class="mt-3 flex gap-2"><input class="${C.input} max-w-52" type="date" id="sched-closed-date" aria-label="Date to close"><button type="button" class="${C.secondary} shrink-0" id="sched-closed-add">Add date</button></div>
<div class="mt-3 flex flex-wrap gap-2" id="sched-closed-list"></div>
</fieldset>
</div>
</div>
<p class="${C.alert}" id="sched-error" role="alert"></p>
<div class="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-end">
<button type="button" class="${C.secondary}" id="sched-reset">Use the default schedule</button>
<button type="button" class="${C.primary}" id="sched-save">Save schedule</button>
</div>
</div>
<div class="${C.card} mb-6 scroll-mt-[136px] p-4 sm:p-6 xl:scroll-mt-[88px]" id="tech-card">
<div class="flex flex-wrap items-start justify-between gap-3">
<div><h2 class="font-display text-lg font-semibold">Technicians</h2>
<p class="mt-1 max-w-[62ch] text-sm text-muted">The people you can assign to a request, one or several per job. Their names go in the customer's confirmation and reminder emails. Removing someone keeps their name on jobs they already had.</p></div>
</div>
<p class="${C.alertInfo}" id="tech-readonly" hidden>Only the owner, or someone with “Edit booking schedule and technicians”, can change the team.</p>
<div class="mt-5 grid max-w-2xl gap-2.5" id="tech-list"></div>
<form class="mt-3 flex max-w-2xl gap-2" id="tech-add-form"><label class="min-w-0 flex-1"><span class="sr-only">New technician's name</span><input class="${C.input}" type="text" maxlength="60" id="tech-new" placeholder="New technician's full name" autocomplete="off"></label><button type="submit" class="${C.secondary} shrink-0" id="tech-add">Add technician</button></form>
<p class="${C.alert}" id="tech-error" role="alert"></p>
<div class="mt-5 flex border-t border-line pt-5 sm:justify-end"><button type="button" class="${C.primary} w-full sm:w-auto" id="tech-save">Save technicians</button></div>
</div>
<div class="${C.card} mb-6 scroll-mt-[136px] p-4 sm:p-6 xl:scroll-mt-[88px]" id="price-card">
<h2 class="font-display text-lg font-semibold">Price book</h2>
<p class="mt-1 max-w-[70ch] text-sm text-muted">Your prices, used for the estimate customers see on the request form and for <b class="font-semibold text-ink">Fill from price book</b> on quotes. Customers only see an estimate when every damaged part matches a line here. A line for one glass part or one make wins over an "Any" line.</p>
<p class="${C.alertInfo}" id="price-readonly" hidden>Only the owner, or someone with “Edit booking schedule and technicians”, can change prices.</p>
<div class="mt-5 grid max-w-md grid-cols-2 gap-4">
<label><span class="${C.label}">Sales tax (%)</span><input class="${C.input}" type="text" inputmode="decimal" id="price-tax" placeholder="0"></label>
<label><span class="${C.label}">Mobile service fee ($)</span><input class="${C.input}" type="text" inputmode="decimal" id="price-fee" placeholder="0"></label>
</div>
<div class="mt-5 hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_6rem_6rem_2.75rem] gap-2 px-1 text-xs font-semibold text-muted 2xl:grid" aria-hidden="true"><span>Service</span><span>Glass part</span><span>Make</span><span>Description</span><span>Low $</span><span>High $</span><span></span></div>
<div class="mt-2 grid gap-2" id="price-rows"></div>
<button type="button" class="${C.secondary} ${C.small} mt-3" id="price-add">+ Add price line</button>
<p class="${C.alert}" id="price-error" role="alert"></p>
<div class="mt-5 flex border-t border-line pt-5 sm:justify-end"><button type="button" class="${C.primary} w-full sm:w-auto" id="price-save">Save prices</button></div>
</div>
</div>
<div class="mt-10" id="set-personal">
<div class="mb-4 flex items-end justify-between gap-3 border-b border-line pb-3"><div><h2 class="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">Just for you</h2><p class="mt-1 text-sm text-muted">Your own preferences and sign-in. Nobody else is affected.</p></div></div>
<div class="grid gap-6 xl:grid-cols-2">
<div class="${C.card} scroll-mt-[136px] p-4 sm:p-6 xl:scroll-mt-[88px]" id="display-card">
<h2 class="font-display text-lg font-semibold">Display</h2>
<p class="mt-1 text-sm text-muted">Saved on this device only.</p>
<div class="mt-4 divide-y divide-line">
<label class="flex cursor-pointer items-center justify-between gap-4 py-4"><span><span class="block font-semibold">Compact rows</span><span class="block text-[13px] text-muted">Fit more requests on screen.</span></span><input type="checkbox" class="peer sr-only" id="set-compact"><span class="${toggle}" aria-hidden="true"></span></label>
<label class="flex cursor-pointer items-center justify-between gap-4 py-4"><span><span class="block font-semibold">Auto-refresh</span><span class="block text-[13px] text-muted">Check for new requests every minute.</span></span><input type="checkbox" class="peer sr-only" id="set-refresh"><span class="${toggle}" aria-hidden="true"></span></label>
<label class="flex items-center justify-between gap-4 py-4"><span><span class="block font-semibold">Start page</span><span class="block text-[13px] text-muted">What opens after you sign in.</span></span><span class="${C.selectWrap} w-44 shrink-0"><select class="${C.select}" id="set-home"><option value="overview">Overview</option><option value="board">Board</option><option value="jobs">Jobs</option><option value="requests">All requests</option></select><span class="${C.selectIcon}">${ICON.chev}</span></span></label>
</div>
</div>
<div class="${C.card} scroll-mt-[136px] p-4 sm:p-6 xl:scroll-mt-[88px]" id="security-card">
<h2 class="font-display text-lg font-semibold">Security</h2>
<p class="mt-1 text-sm text-muted">You stay signed in for 12 hours, or 30 days if you ticked Remember me. Signing out elsewhere keeps you signed in here.</p>
<div class="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5"><span><span class="block font-semibold">Other devices</span><span class="block text-[13px] text-muted">Sign out every other browser using your account.</span></span><button class="${C.dangerSoft} ${C.small} shrink-0" type="button" id="revoke-others">Sign out others</button></div>
</div>
</div>
</div>
</div>
</div>
</section>

</main>
</div>

<dialog id="drawer" class="m-0 ml-auto h-dvh max-h-dvh w-[min(860px,100vw)] max-w-none overflow-hidden border-0 border-l border-line bg-canvas p-0 text-ink shadow-pop backdrop:bg-night/45 open:flex open:flex-col open:animate-slide motion-reduce:open:animate-none" aria-labelledby="drawer-title">
<header class="shrink-0 border-b border-line bg-white px-5 pt-4 pb-4 sm:px-6" id="drawer-head"></header>
<div class="min-h-0 flex-1 overflow-y-auto" id="drawer-body"></div>
</dialog>

<dialog id="confirm" class="m-auto w-[min(440px,calc(100vw-2rem))] rounded-2xl border border-line bg-white p-0 text-ink shadow-pop backdrop:bg-night/55 backdrop:backdrop-blur-[3px] open:animate-pop motion-reduce:open:animate-none" aria-labelledby="confirm-title" aria-describedby="confirm-text">
<form method="dialog" class="p-6">
<div class="grid size-11 place-items-center rounded-full" id="confirm-icon"></div>
<h2 class="mt-4 font-display text-lg font-semibold" id="confirm-title"></h2>
<p class="mt-1.5 text-sm text-muted" id="confirm-text"></p>
<div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
<button class="${C.secondary}" value="cancel" id="confirm-cancel">Cancel</button>
<button class="${C.primary}" value="ok" id="confirm-ok">Confirm</button>
</div>
</form>
</dialog>
<dialog id="move" class="m-auto w-[min(460px,calc(100vw-2rem))] rounded-2xl border border-line bg-white p-0 text-ink shadow-pop backdrop:bg-night/55 backdrop:backdrop-blur-[3px] open:animate-pop motion-reduce:open:animate-none" aria-labelledby="move-title">
<form class="p-6" id="move-form" novalidate>
<h2 class="font-display text-lg font-semibold" id="move-title">Change appointment time</h2>
<p class="mt-1.5 text-sm text-muted" id="move-text"></p>
<div class="mt-5 grid gap-4 sm:grid-cols-2">
<label><span class="${C.label}">Day</span><input class="${C.input}" type="date" id="move-date" required></label>
<label><span class="${C.label}">Time window</span><span class="${C.selectWrap}"><select class="${C.select}" id="move-window" required></select><span class="${C.selectIcon}">${ICON.chev}</span></span></label>
</div>
<p class="mt-3 text-[13px] text-muted empty:hidden" id="move-note" aria-live="polite"></p>
<p class="${C.alert}" id="move-error" role="alert"></p>
<div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
<button class="${C.secondary}" type="button" id="move-cancel">Cancel</button>
<button class="${C.primary}" type="submit" id="move-ok">Save new time</button>
</div>
</form>
</dialog>
<dialog id="unavail" class="m-auto w-[min(460px,calc(100vw-2rem))] rounded-2xl border border-line bg-white p-0 text-ink shadow-pop backdrop:bg-night/55 backdrop:backdrop-blur-[3px] open:animate-pop motion-reduce:open:animate-none" aria-labelledby="unavail-title">
<form class="p-6" id="unavail-form" novalidate>
<h2 class="font-display text-lg font-semibold" id="unavail-title">Time no longer available</h2>
<p class="mt-1.5 text-sm text-muted" id="unavail-text"></p>
<div class="mt-4">
<label><span class="${C.label}">Reason the customer sees</span><span class="${C.selectWrap}"><select class="${C.select}" id="unavail-reason" required>
<option value="emergency">An urgent job came up</option>
<option value="technician">Technician unavailable</option>
<option value="weather">Weather</option>
<option value="parts">Glass hasn't arrived</option>
<option value="other">Other (write it below)</option>
</select><span class="${C.selectIcon}">${ICON.chev}</span></span></label>
<label class="mt-4 block"><span class="${C.label}" id="unavail-note-label">Add a note for the customer (optional)</span><textarea class="${C.input} min-h-24 resize-y" id="unavail-note" maxlength="300" placeholder="For example: Our technician was called to a roadside emergency. We'll prioritize your new time."></textarea></label>
</div>
<p class="mt-3 text-[13px] text-muted">They get an apology email with a private link to pick any open time. The current time is freed for others.</p>
<p class="${C.alert}" id="unavail-error" role="alert"></p>
<div class="mt-5 flex justify-end gap-2">
<button class="${C.secondary}" type="button" id="unavail-cancel">Cancel</button>
<button class="${C.primary}" type="submit" id="unavail-ok">Free time &amp; email</button>
</div>
</form>
</dialog>
<div class="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2" id="toasts" aria-live="polite"></div>`;

const script = `
(function(){
var C=__C__,ICON=__ICON__;
var $=function(id){return document.getElementById(id)};
var $$=function(sel,root){return [].slice.call((root||document).querySelectorAll(sel))};
var LABELS={'requests.view':'View requests','requests.edit':'Edit status and notes','requests.delete':'Delete requests','team.manage':'Manage team','schedule.manage':'Edit booking schedule and technicians','jobs.own':'See and finish their own jobs'};
var ROLE_HELP={viewer:'Viewer: can see requests.',editor:'Editor: can see requests and update their status and notes.',manager:'Manager: full access to requests, and can invite and manage the team.',technician:'Technician: sees only the jobs they are assigned to, with addresses and photos, and can mark them done. Link their sign-in email to their name in Settings, Technicians.',custom:'Custom: choose exactly what this person can do.'};
// Spam is no longer shown in the admin; a request already marked spam keeps that status.
var STATUSES=['new','contacted','booked','closed'];
// Shown names. The stored status stays 'closed'; the team sees it as Done.
var STATUS_LABEL={new:'New',contacted:'Contacted',booked:'Booked',closed:'Done',spam:'Spam'};
function label(s){return STATUS_LABEL[s]||cap(s)}
var TITLES={overview:'Overview',board:'Board',jobs:'Jobs',requests:'Requests',calendar:'Calendar',team:'Team',profile:'Profile',settings:'Settings'};
var SUBS={overview:'Your team at a glance.',jobs:'Each technician’s appointments for the day, with addresses and phone numbers.',board:'Every request by status. Drag a card to move it.',calendar:'Requested and confirmed appointments. New Orleans time.',requests:'Newest first. Times are New Orleans time.',team:'Invite people, choose what they can do, and turn access off when they leave.',profile:'Your account details.',settings:'Business settings for the whole team, and your own preferences.'};
var me=null,stats=null,current='overview',state={page:1,status:'',q:'',pageSize:50,total:0},inviteToken='',open={},pending=null,refreshTimer=null;
var prefs={compact:localStorage.getItem('tmi-admin-compact')==='1',refresh:localStorage.getItem('tmi-admin-refresh')!=='0',home:localStorage.getItem('tmi-admin-home')||'overview'};
function el(tag,props,kids){var n=document.createElement(tag);for(var k in props||{}){var v=props[k];if(v===false||v==null)continue;if(k==='text')n.textContent=v;else if(k==='html')n.innerHTML=v;else n.setAttribute(k,v)}(kids||[]).forEach(function(c){if(c)n.appendChild(typeof c==='string'?document.createTextNode(c):c)});return n}
function api(path,method,data){return fetch(path,{method:method||'GET',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}).then(function(r){return r.json().catch(function(){return {}}).then(function(b){b.status=r.status;return b})},function(){return {status:0,error:'Could not reach the server. Check your connection and try again.'}})}
function can(p){return me&&me.permissions.indexOf(p)>=0}
function busy(btn,on){btn.disabled=on;btn.setAttribute('aria-busy',on?'true':'false')}
function fmt(d,opts){return new Date(d).toLocaleString('en-US',Object.assign({timeZone:'America/Chicago'},opts||{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))}
function ago(d){var s=(Date.now()-new Date(d))/1000;if(s<60)return 'just now';if(s<3600)return Math.floor(s/60)+'m ago';if(s<86400)return Math.floor(s/3600)+'h ago';return Math.floor(s/86400)+'d ago'}
function cap(s){return s?s[0].toUpperCase()+s.slice(1):s}
function initials(text){var n=String(text||'?').split('@')[0].replace(/[^a-z0-9]+/gi,' ').trim().split(' ');return ((n[0]||'?')[0]+(n[1]?n[1][0]:'')).toUpperCase()}
function nameOf(email){return cap(String(email||'').split('@')[0].split(/[._-]/)[0])}
function roleChip(role){return el('span',{class:C.role+' '+(role==='superadmin'?C.roleSuper:C.roleOther),text:role})}
function pill(kind,text){return el('span',{class:C.pill+' '+C.status[kind],text:text})}
function selectBox(select){return el('span',{class:C.selectWrap},[select,el('span',{class:C.selectIcon,html:ICON.chev})])}
function roleOptions(select,selected){select.textContent='';['viewer','editor','technician','manager','custom'].forEach(function(r){var o=el('option',{value:r,text:cap(r)});if(r===selected)o.selected=true;select.appendChild(o)})}
function permBoxes(box,checked){box.textContent='';me.allPermissions.forEach(function(p){var c=el('input',{type:'checkbox',value:p,class:C.check});c.checked=checked.indexOf(p)>=0;if(!can(p))c.disabled=true;box.appendChild(el('label',{class:C.permLabel},[c,el('span',{text:LABELS[p]})]))})}
function chosen(box){return $$('input:checked',box).map(function(c){return c.value})}
function say(node,kind,text){node.className=kind==='ok'?C.savedOk:kind==='bad'?C.savedBad:C.saved;node.textContent=text}
function toast(text,bad){var t=el('div',{class:bad?C.toastBad:C.toast,role:'status'},[el('span',{html:bad?ICON.alert:ICON.check}),text]);$('toasts').appendChild(t);setTimeout(function(){t.remove()},4000)}
function emptyState(title,text){return el('div',{class:C.empty},[el('h3',{class:C.emptyTitle,text:title}),el('p',{class:C.emptyText,text:text})])}

// ---- confirmation modal ----
function confirmBox(o){
  var d=$('confirm');$('confirm-title').textContent=o.title;$('confirm-text').textContent=o.text;
  $('confirm-ok').textContent=o.ok||'Confirm';$('confirm-ok').className=o.danger?C.danger:C.primary;
  $('confirm-icon').className='grid size-11 place-items-center rounded-full '+(o.danger?'bg-[#fde4e4] text-[#a10002]':'bg-[#eef1ff] text-navy');
  $('confirm-icon').innerHTML=o.danger?ICON.alert:ICON.shield;
  return new Promise(function(resolve){pending=resolve;d.returnValue='';d.showModal();$('confirm-cancel').focus()});
}
$('confirm').addEventListener('close',function(){var r=pending;pending=null;if(r)r($('confirm').returnValue==='ok')});
$('confirm').addEventListener('click',function(e){if(e.target===this)this.close('cancel')});

$$('[data-reveal]').forEach(function(b){b.onclick=function(){var i=$(b.getAttribute('data-reveal'));var showing=i.type==='password';i.type=showing?'text':'password';b.innerHTML=showing?ICON.eyeOff:ICON.eye;b.setAttribute('aria-label',showing?'Hide password':'Show password');b.setAttribute('aria-pressed',String(showing))}});

// ---- views ----
function view(name){var app=name==='app';$('boot').hidden=true;$('auth').hidden=app;$('v-app').hidden=!app;['login','forgot','invite'].forEach(function(v){$('v-'+v).hidden=v!==name})}
function start(){
  var m=location.hash.match(/invite=([A-Za-z0-9_-]+)/);
  if(m){inviteToken=m[1];history.replaceState(null,'',location.pathname);return openInvite()}
  api('/api/admin/me').then(function(b){if(b.status===200){me=b;enterApp();return}stopRefresh();view('login');$('login-error').className=C.alert;$('login-error').textContent=b.status===401?'':(b.error||'Could not reach the server. Refresh the page to try again.');$('login-email').focus()})
}
function enterApp(){
  view('app');stats=null;
  $('avatar').textContent=initials(me.email);$('profile-name').textContent=me.email;$('profile-role').textContent=me.role;
  var who=$('who');who.textContent='';
  who.appendChild(el('span',{class:C.avatar,text:initials(me.email)}));
  who.appendChild(el('span',{class:'min-w-0'},[el('span',{class:'block truncate text-sm font-semibold',text:me.email}),el('span',{class:'mt-1 block'},[roleChip(me.role)])]));
  $('tab-team').hidden=!can('team.manage');$('nav-admin').hidden=!can('team.manage');
  var viewing=can('requests.view');$('inbox-btn').hidden=!viewing;$('cal-btn').hidden=!viewing;$('search-wrap').hidden=!viewing;
  buildStatusNav();applyPrefs();if(viewing)loadTechs();
  // Technician accounts: only My jobs (and their profile and display settings).
  techOnly=!viewing&&can('jobs.own');
  ['nav-overview','nav-requests','nav-statuses','nav-status-title','schedule-card','tech-card','price-card'].forEach(function(id){if($(id))$(id).hidden=techOnly});
  $('nav-jobs').querySelector('span').textContent=techOnly?'My jobs':'Jobs';
  var at=readPath();
  var page=at.page||(at.request?(techOnly?'jobs':'requests'):(techOnly?'jobs':viewing?prefs.home:'overview')),status=STATUSES.indexOf(at.status)>=0?at.status:'';
  if(techOnly&&['jobs','profile','settings'].indexOf(page)<0)page='jobs';
  if(page==='team'&&!can('team.manage'))page='overview';
  if(['requests','calendar','board'].indexOf(page)>=0&&!viewing)page=techOnly?'jobs':'overview';
  if(page==='jobs'&&!viewing&&!techOnly)page='overview';
  $('nav-board').hidden=!viewing;$('nav-calendar').hidden=!viewing;$('nav-jobs').hidden=!viewing&&!techOnly;
  go(page,status,{replace:true});
  // A shared /admin/request/<id> link: the page underneath, then the request on top.
  if(at.request&&(viewing||techOnly))openRequestById(at.request,false);
  loadStats();startRefresh();
}
// Admin addresses: /admin/board, /admin/requests/new, /admin/request/<id> (no #).
var PAGES=['overview','board','requests','jobs','calendar','team','profile','settings'];
function pagePath(page,status){return '/admin/'+page+(page==='requests'&&status?'/'+status:'')}
function readPath(){
  var p=location.pathname.replace(/[/]+$/,'');
  var m=p.match(/^[/]admin[/]request[/]([0-9a-fA-F-]{36})$/);if(m)return {request:m[1]};
  m=p.match(/^[/]admin[/]([a-z]+)(?:[/]([a-z]+))?$/);if(m&&PAGES.indexOf(m[1])>=0)return {page:m[1],status:m[2]||''};
  // Older links used #page/status.
  m=location.hash.match(/^#([a-z]+)(?:[/]([a-z]+))?$/);if(m&&PAGES.indexOf(m[1])>=0)return {page:m[1],status:m[2]||''};
  return {};
}
window.addEventListener('popstate',function(){
  if(!me)return;var at=readPath();
  if(at.request)return openRequestById(at.request,true);
  if($('drawer').open)closeDrawer();
  var page=at.page||'overview';
  if(page!==current||(page==='requests'&&(at.status||'')!==state.status))go(page,at.status||'',{pop:true});
});
function go(page,status,opts){
  opts=opts||{};current=page;closeMenus();closeNav();
  if(page==='requests'){state.status=status||'';state.page=1}
  var path=pagePath(page,state.status);
  if(!opts.pop&&location.pathname+location.hash!==path)history[opts.replace?'replaceState':'pushState'](null,'',path);
  PAGES.forEach(function(p){$('p-'+p).hidden=p!==page});
  $$('[data-nav]',$('sidebar')).forEach(function(b){var on=b.getAttribute('data-nav')===page&&(page!=='requests'||(b.getAttribute('data-status')||'')===state.status);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  $('page-title').textContent=page==='requests'?(state.status?label(state.status)+' requests':'All requests'):TITLES[page];
  $('page-sub').textContent=SUBS[page];
  if(page==='overview')renderOverview();
  if(page==='requests')loadRequests();
  if(page==='team')loadTeam();
  if(page==='profile')renderProfile();
  if(page==='settings'){renderSettings();loadScheduleSettings();loadTechSettings();loadPrices()}
  if(page==='calendar')loadCalendar();
  if(page==='board')loadBoard();
  if(page==='jobs')loadJobs();
  window.scrollTo(0,0);
}
$$('[data-nav]').forEach(function(b){b.onclick=function(){go(b.getAttribute('data-nav'),b.getAttribute('data-status')||'')}});
$$('[data-goto]').forEach(function(b){b.onclick=function(){go('requests',b.getAttribute('data-goto'))}});
$('refresh').onclick=function(){loadStats();go(current,state.status)};

// ---- sidebar drawer and menus ----
function closeNav(){$('sidebar').setAttribute('data-open','false');$('scrim').hidden=true}
$('nav-open').onclick=function(){$('sidebar').setAttribute('data-open','true');$('scrim').hidden=false;$('nav-close').focus()};
$('nav-close').onclick=closeNav;$('scrim').onclick=closeNav;
function closeMenus(){[['inbox-btn','inbox'],['profile-btn','profile-menu']].forEach(function(p){$(p[1]).hidden=true;$(p[0]).setAttribute('aria-expanded','false')})}
function toggleMenu(btn,menu){var opening=menu.hidden;closeMenus();if(opening){menu.hidden=false;btn.setAttribute('aria-expanded','true');var first=menu.querySelector('button');if(first)first.focus()}}
$('cal-btn').onclick=function(){go('calendar')};
$('inbox-btn').onclick=function(e){e.stopPropagation();toggleMenu(this,$('inbox'))};
$('profile-btn').onclick=function(e){e.stopPropagation();toggleMenu(this,$('profile-menu'))};
document.addEventListener('click',function(e){if(!e.target.closest('#inbox,#profile-menu'))closeMenus()});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!$('confirm').open){closeMenus();closeNav()}});
$('inbox-all').onclick=function(){go('requests','new')};

// ---- sign in / out ----
$('v-login').onsubmit=function(e){e.preventDefault();var btn=this.querySelector('[type=submit]');$('login-error').className=C.alert;$('login-error').textContent='';
  if(!$('login-email').value||!$('login-password').value){$('login-error').textContent='Enter your email and password.';return}
  busy(btn,true);api('/api/admin/login','POST',{email:$('login-email').value,password:$('login-password').value,remember:$('login-remember').checked}).then(function(b){busy(btn,false);if(b.ok){$('login-password').value='';start()}else{$('login-error').textContent=b.error||'Could not sign in.';$('login-password').select()}})};
$('logout').onclick=function(){closeMenus();confirmBox({title:'Sign out?',text:'You will need your email and password to sign back in.',ok:'Sign out',danger:true}).then(function(yes){if(!yes)return;api('/api/admin/logout','POST').then(function(){me=null;open={};stopRefresh();history.replaceState(null,'','/admin');view('login')})})};

// ---- forgot password ----
$('to-forgot').onclick=function(){view('forgot');$('forgot-step1').hidden=false;$('forgot-step2').hidden=true;$('forgot-error').textContent='';$('forgot-email').value=$('login-email').value;$('forgot-email').focus()};
$('forgot-back').onclick=function(){view('login')};
$('forgot-send').onclick=function(){var b0=this;$('forgot-error').textContent='';if(!$('forgot-email').value){$('forgot-error').textContent='Enter your admin email.';return}busy(b0,true);api('/api/admin/password/forgot','POST',{email:$('forgot-email').value}).then(function(b){busy(b0,false);if(b.sent){$('forgot-step1').hidden=true;$('forgot-step2').hidden=false;$('forgot-code').focus()}else $('forgot-error').textContent=b.error||'Could not send the code.'})};
$('forgot-reset').onclick=function(){var b0=this;busy(b0,true);$('forgot-error').textContent='';api('/api/admin/password/reset','POST',{email:$('forgot-email').value,code:$('forgot-code').value,password:$('forgot-password').value}).then(function(b){busy(b0,false);if(b.ok){view('login');$('login-email').value=$('forgot-email').value;$('login-error').className=C.alertOk;$('login-error').textContent='Password changed. Sign in with your new password.';$('login-password').focus()}else $('forgot-error').textContent=b.error||'Could not reset the password.'})};

// ---- invite ----
function openInvite(){view('invite');$('invite-step1').hidden=false;$('invite-step2').hidden=true;$('invite-for').textContent='Checking your invite…';api('/api/admin/invite/check','POST',{token:inviteToken}).then(function(b){if(b.email){$('invite-for').textContent='Invited: '+b.email+' as '+b.role;$('invite-password').focus()}else{$('invite-for').textContent='';$('invite-step1').hidden=true;$('invite-error').textContent=b.error||'This invite link is not valid.'}})}
function sendInviteCode(btn){$('invite-error').textContent='';if($('invite-password').value!==$('invite-confirm').value){$('invite-error').textContent='The passwords do not match.';return}busy(btn,true);api('/api/admin/invite/accept','POST',{token:inviteToken,password:$('invite-password').value}).then(function(b){busy(btn,false);if(b.sent){$('invite-step1').hidden=true;$('invite-step2').hidden=false;$('invite-code').value='';$('invite-code').focus()}else $('invite-error').textContent=b.error||'Could not send the code.'})}
$('invite-accept').onclick=function(){sendInviteCode(this)};
$('invite-resend').onclick=function(){sendInviteCode(this)};
$('invite-verify').onclick=function(){var b0=this;busy(b0,true);$('invite-error').textContent='';api('/api/admin/invite/verify','POST',{token:inviteToken,code:$('invite-code').value}).then(function(b){busy(b0,false);if(b.ok){inviteToken='';start()}else $('invite-error').textContent=b.error||'Could not create the account.'})};

// ---- stats, inbox and auto-refresh ----
function buildStatusNav(){var box=$('nav-statuses');box.textContent='';STATUSES.forEach(function(s){var b=el('button',{class:C.navItem,'data-nav':'requests','data-status':s,id:'nav-status-'+s},[el('span',{class:C.navDot+' '+C.bar[s]}),el('span',{text:label(s)}),el('span',{class:s==='new'?C.navCountHot:C.navCount,'data-count':s,hidden:''})]);b.onclick=function(){go('requests',s)};box.appendChild(b)})}
function loadLeads(){
  if(!can('requests.view'))return;
  api('/api/admin/leads').then(function(b){
    var card=$('leads-card'),box=$('leads');if(!b.leads){card.hidden=true;return}
    box.textContent='';card.hidden=!b.leads.length;
    b.leads.forEach(function(l){
      var call=el('a',{class:C.secondary+' '+C.small,href:'tel:'+String(l.phone).split('').filter(function(ch){return '0123456789+'.indexOf(ch)>=0}).join('')},[el('span',{html:ICON.phone}),'Call']);
      var kids=[call];
      if(can('requests.edit')){var x=el('button',{type:'button',class:C.secondary+' '+C.small,text:'Dismiss','aria-label':'Dismiss '+l.full_name});
        x.onclick=function(){busy(x,true);api('/api/admin/leads/'+l.id+'/dismiss','POST',{}).then(function(res){busy(x,false);if(res.ok){toast(l.full_name+' dismissed');loadLeads()}else toast(res.error||'Could not dismiss',true)})};kids.push(x)}
      box.appendChild(el('div',{class:'flex flex-wrap items-center gap-3 px-5 py-3.5'},[
        el('span',{class:C.avatar+' size-9 text-xs',text:initials(l.full_name)}),
        el('span',{class:'min-w-0 flex-1'},[el('span',{class:'block truncate text-sm font-semibold',text:l.full_name+' · '+l.phone}),
          el('span',{class:'block truncate text-[13px] text-muted',text:[l.service_name,l.location,ago(l.created_at)].filter(Boolean).join(' · ')})]),
        el('span',{class:'flex shrink-0 gap-2'},kids)]))});
  });
}
function loadStats(){
  if(!can('requests.view'))return;
  loadLeads();
  api('/api/admin/stats').then(function(b){
    if(b.status===401)return start();
    if(!b.counts)return;stats=b;
    $$('[data-count]').forEach(function(n){var k=n.getAttribute('data-count');var v=k==='total'?b.total:b.counts[k];n.textContent=v||'';n.hidden=!v});
    var badge=$('inbox-badge');badge.textContent=b.counts.new>99?'99+':b.counts.new;badge.hidden=!b.counts.new;
    $('inbox-btn').setAttribute('aria-label',b.counts.new?b.counts.new+' new requests':'No new requests');
    $('inbox-count').textContent=b.counts.new+' waiting';
    var list=$('inbox-list');list.textContent='';
    if(!b.latestNew.length)list.appendChild(el('p',{class:'px-3 py-6 text-center text-sm text-muted',text:'You are all caught up.'}));
    b.latestNew.forEach(function(r){var i=el('button',{class:C.inboxItem},[el('span',{class:C.avatar+' size-8 text-xs',text:initials(r.full_name)}),el('span',{class:'min-w-0 flex-1'},[el('span',{class:'flex items-center justify-between gap-2'},[el('span',{class:'truncate text-sm font-semibold',text:r.full_name}),el('span',{class:'shrink-0 text-xs text-muted',text:ago(r.created_at)})]),el('span',{class:'block truncate text-[13px] text-muted',text:r.service_name+(r.request_type==='urgent'?' · Urgent':'')})])]);i.onclick=function(){openRequest(r)};list.appendChild(i)});
    if(current==='overview')renderOverview();
  });
}
function startRefresh(){stopRefresh();if(prefs.refresh)refreshTimer=setInterval(function(){if(!document.hidden)loadStats()},60000)}
function stopRefresh(){clearInterval(refreshTimer);refreshTimer=null}

// ---- overview ----
function statCard(o){var b=el('button',{class:C.stat,type:'button'},[el('span',{class:'flex items-center justify-between gap-2'},[el('span',{class:'text-[13px] font-semibold text-muted',text:o.label}),el('span',{class:C.statIcon+' '+o.tone,html:o.icon})]),el('span',{},[el('span',{class:'block font-display text-3xl font-semibold tracking-[-0.02em]',text:String(o.value)}),el('span',{class:'mt-1 block text-[13px] text-muted',text:o.hint})])]);b.onclick=o.go;return b}
function renderOverview(){
  var h=Number(fmt(new Date(),{hour:'numeric',hour12:false}));
  $('greeting').textContent=(h<12?'Good morning':h<18?'Good afternoon':'Good evening')+(me?', '+nameOf(me.email):'');
  $('today').textContent=fmt(new Date(),{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  var locked=!can('requests.view');$('overview-locked').hidden=!locked;$('overview-body').hidden=locked;
  if(locked){$('overview-locked').textContent='';$('overview-locked').appendChild(el('div',{class:C.card},[emptyState('No access to requests yet','Your account is set up, but it cannot view requests. Ask the superadmin to give you access.')]));return}
  if(!stats){$('stats').textContent='';for(var k=0;k<4;k++)$('stats').appendChild(el('div',{class:C.skelBar+' h-[132px] rounded-2xl'}));return}
  var c=stats.counts;$('stats').textContent='';
  [{label:'New',value:c.new,hint:'Waiting for a first call',icon:ICON.inbox,tone:'bg-[#e7ebff] text-royal',go:function(){go('requests','new')}},
   {label:'Urgent',value:stats.urgent,hint:'New and marked urgent',icon:ICON.bolt,tone:'bg-[#fde4e4] text-signal',go:function(){go('requests','new')}},
   {label:'Booked',value:c.booked,hint:'Confirmed with the customer',icon:ICON.calendar,tone:'bg-[#ddf4e6] text-[#0b6b34]',go:function(){go('requests','booked')}},
   {label:'All requests',value:stats.total,hint:'Everything received',icon:ICON.grid,tone:'bg-[#eef1ff] text-navy',go:function(){go('requests','')}}].forEach(function(o){$('stats').appendChild(statCard(o))});
  var att=$('attention');att.textContent='';
  if(!stats.latestNew.length)att.appendChild(emptyState('All caught up','Nothing is waiting. New website requests appear here first.'));
  stats.latestNew.forEach(function(r){var b=el('button',{class:C.attention},[el('span',{class:C.avatar,text:initials(r.full_name)}),el('span',{class:'min-w-0 flex-1'},[el('span',{class:C.main,text:r.full_name}),el('span',{class:C.sub,text:r.service_name+' · '+r.vehicle})]),r.request_type==='urgent'?el('span',{class:C.flag,text:'Urgent'}):null,el('span',{class:'hidden shrink-0 text-[13px] text-muted sm:block',text:ago(r.created_at)})]);b.onclick=function(){openRequest(r)};att.appendChild(b)});
  var bar=$('pipeline-bar'),pl=$('pipeline');bar.textContent='';pl.textContent='';
  var shown=STATUSES.reduce(function(n,s){return n+(c[s]||0)},0);
  STATUSES.forEach(function(s){var v=c[s]||0,pct=shown?v/shown*100:0;if(v){var seg=el('span',{class:C.bar[s]+' h-full'});seg.style.width=pct+'%';bar.appendChild(seg)}
    var b=el('button',{class:'flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-canvas'},[el('span',{class:C.navDot+' '+C.bar[s]}),el('span',{class:'flex-1 font-medium',text:label(s)}),el('span',{class:'font-semibold',text:String(v)}),el('span',{class:'w-12 text-right text-[13px] text-muted',text:Math.round(pct)+'%'})]);b.onclick=function(){go('requests',s)};pl.appendChild(el('li',{},[b]))});
  renderInsights();
}

// ---- overview: quotes and sources ----
function renderInsights(){
  if(!stats||!stats.quotes)return;
  var q=stats.quotes,box=$('quote-stats');box.textContent='';
  [['Sent',q.sent,'text-ink'],['Booked',q.booked,'text-[#0b6b34]'],['Waiting',q.waiting,'text-[#7a4b00]'],['Declined',q.declined,'text-muted']].forEach(function(x){
    box.appendChild(el('div',{class:'rounded-xl bg-canvas px-3 py-3'},[el('span',{class:'block font-display text-2xl font-semibold tabular-nums '+x[2],text:String(x[1])}),el('span',{class:'text-xs font-semibold text-muted',text:x[0]})]))});
  var rate=q.sent?Math.round(q.booked/q.sent*100):0;
  $('quote-value').textContent=q.sent?usd(q.sentValue)+' quoted · '+usd(q.bookedValue)+' booked ('+rate+'% of quotes booked).':'No quotes sent yet. Send one from a quotation request.';
  var src=stats.sources||{},names={website:'Website or Google',facebook:'Facebook page',referral:'Referral',other:'Other'},total=0,list=$('sources');list.textContent='';
  Object.keys(names).forEach(function(k){total+=src[k]||0});
  if(!total){list.appendChild(el('li',{class:'text-sm text-muted',text:'No answers yet. New requests will fill this in.'}));return}
  Object.keys(names).sort(function(a,b){return (src[b]||0)-(src[a]||0)}).forEach(function(k){var v=src[k]||0,pct=Math.round(v/total*100);
    var bar=el('span',{class:'block h-2 rounded-full bg-royal'});bar.style.width=Math.max(pct,v?2:0)+'%';
    list.appendChild(el('li',{},[el('div',{class:'flex justify-between text-sm'},[el('span',{class:'font-medium',text:names[k]}),el('span',{class:'tabular-nums text-muted',text:v+' · '+pct+'%'})]),el('span',{class:'mt-1.5 block h-2 rounded-full bg-canvas'},[bar])]))});
}

// ---- jobs: one technician's day ----
var jobs={day:'',tech:null};
try{var savedTech=localStorage.getItem('tmi-jobs-tech');if(savedTech!==null)jobs.tech=savedTech}catch(e){}
function jobCard(r,asap){
  var name=el('button',{type:'button',class:'text-left font-display text-lg font-semibold hover:text-royal',text:r.full_name});name.onclick=function(){openRequest(r)};
  return el('article',{class:C.card+' grid gap-3 p-4 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto] sm:items-start sm:p-5'},[
    asap?el('div',{},[el('span',{class:'block font-display text-base font-semibold text-signal',text:'As soon as possible'}),el('span',{class:'block text-[13px] text-muted',text:'Urgent · '+ago(r.created_at)})])
      :el('div',{},[el('span',{class:'block font-display text-base font-semibold tabular-nums',text:r.window_time||''}),el('span',{class:'block text-[13px] text-muted',text:r.window_name||''})]),
    el('div',{class:'min-w-0'},[
      el('div',{class:'flex flex-wrap items-center gap-2'},[name,asap?el('span',{class:C.flag,text:'Urgent'}):pill(confirmed(r)?'booked':'contacted',confirmed(r)?'Confirmed':'Requested')]),
      el('p',{class:'mt-0.5 text-sm',text:r.service_name+' · '+r.vehicle}),
      r.damage_text?el('p',{class:'mt-0.5 text-[13px] text-ink-2',text:r.damage_text}):null,
      el('a',{class:C.contact+' mt-1.5 text-sm',href:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(r.location),target:'_blank',rel:'noopener'},[r.location]),
      el('p',{class:'mt-1.5 text-[13px] font-semibold '+(r.technician_names.length?'text-navy':'text-[#8a5300]'),text:r.technician_names.length?r.technician_names.join(', '):'No technician yet'}),
      r.photo_count?el('p',{class:'mt-1 text-[13px] text-muted',text:r.photo_count+' photo'+(r.photo_count===1?'':'s')+' from the customer'}):null,
      r.notes?el('p',{class:'mt-2 rounded-lg bg-canvas px-3 py-2 text-[13px] whitespace-pre-wrap',text:r.notes}):null]),
    el('a',{class:C.secondary+' '+C.small+' justify-self-start',href:'tel:'+r.phone,html:ICON.phone},[' Call'])]);
}
function loadJobs(){
  if(!jobs.day)jobs.day=todayCentral();
  // First visit: open on your own jobs when your account is linked to a technician.
  if(jobs.tech===null)jobs.tech=me&&me.technicianId?me.technicianId:'';
  var sel=$('jobs-tech'),keep=jobs.tech;sel.textContent='';
  [['','All technicians'],['none','Not assigned yet']].concat((techCache||[]).filter(function(t){return t.active}).map(function(t){return [t.id,t.name+(me&&t.id===me.technicianId?' (you)':'')]})).forEach(function(o){sel.appendChild(el('option',{value:o[0],text:o[1]}))});
  sel.value=keep;if(sel.value!==keep&&techCache){jobs.tech='';sel.value=''}
  sel.closest('label').hidden=techOnly;
  if(!techCache)loadTechs().then(function(){if(current==='jobs'&&techCache)loadJobs()});
  var d=jobs.day,t=todayCentral();
  $('jobs-title').textContent=(d===t?'Today, ':d===addDay(t,1)?'Tomorrow, ':'')+dayLabel(d);
  $('jobs-error').textContent='';var list=$('jobs-list');list.setAttribute('aria-busy','true');
  api('/api/admin/jobs?date='+d+(techOnly?'':'&tech='+encodeURIComponent(jobs.tech))).then(function(b){list.removeAttribute('aria-busy');
    if(b.status===401)return start();
    if(!b.rows){$('jobs-error').textContent=b.error||'Could not load the jobs.';return}
    list.textContent='';
    if(techOnly&&!b.me){list.appendChild(el('div',{class:C.card},[emptyState('Your account isn’t linked yet','Ask the owner to add your sign-in email to your name in Settings, Technicians.')]));return}
    if(b.asap.length){list.appendChild(el('h3',{class:'mt-1 text-xs font-semibold tracking-[0.08em] text-signal uppercase',text:'Urgent, no time set'}));b.asap.forEach(function(r){list.appendChild(jobCard(r,true))});
      list.appendChild(el('h3',{class:'mt-3 text-xs font-semibold tracking-[0.08em] text-muted uppercase',text:'Booked for this day'}))}
    if(!b.rows.length){list.appendChild(el('div',{class:C.card},[emptyState('No jobs',techOnly?'Nothing booked for you on this day.':'Nothing booked '+(jobs.tech?'for this technician ':'')+'on this day.')]));return}
    b.rows.forEach(function(r){list.appendChild(jobCard(r,false))});
  });
}
$('jobs-tech').onchange=function(){jobs.tech=$('jobs-tech').value;try{localStorage.setItem('tmi-jobs-tech',jobs.tech)}catch(e){}loadJobs()};
$('jobs-prev').onclick=function(){jobs.day=addDay(jobs.day||todayCentral(),-1);loadJobs()};
$('jobs-next').onclick=function(){jobs.day=addDay(jobs.day||todayCentral(),1);loadJobs()};
$('jobs-today').onclick=function(){jobs.day=todayCentral();loadJobs()};
$('jobs-tomorrow').onclick=function(){jobs.day=addDay(todayCentral(),1);loadJobs()};

// ---- requests ----
function shortType(r){return (r.request_type_label||'').replace(/^Request a Service:\\s*/,'').replace(/^Request an?\\s*/,'')}
function fact(label,value){if(!value)return null;return el('div',{},[el('dt',{class:C.dt,text:label}),el('dd',{class:C.dd},[value])])}
// A row in the requests list. Clicking it opens the request in the side panel.
function requestItem(r){
  var item=el('article',{class:'border-b border-line last:border-b-0','data-id':r.id});
  var row=el('button',{class:C.rqRow+(drawerR&&drawerR.id===r.id?' '+C.rqOpen:''),type:'button','aria-haspopup':'dialog'},[
    el('span',{class:C.cStatus},[pill(r.status,label(r.status))]),
    el('span',{class:C.cName},[el('span',{class:C.main,text:r.full_name}),el('span',{class:C.sub+(r.request_type==='urgent'?' font-semibold text-signal!':''),text:shortType(r)})]),
    el('span',{class:C.cWide},[el('span',{class:C.main,text:r.service_name}),el('span',{class:C.sub,text:r.vehicle})]),
    el('span',{class:C.cWide},[el('span',{class:C.sub,text:r.location})]),
    el('span',{class:C.cTime},[el('span',{class:C.sub,text:fmt(r.created_at)})]),
    el('span',{class:C.chev+' -rotate-90',html:ICON.chev})]);
  row.onclick=function(){openRequest(r)};
  item.appendChild(row);
  return item;
}

// ---- request side panel ----
var drawerR=null,drawerFrom=null,techOnly=false;
function openRequest(r,fromAddress){
  var path='/admin/request/'+r.id;
  if(!fromAddress&&location.pathname!==path)history[$('drawer').open?'replaceState':'pushState'](null,'',path);
  if(!$('drawer').open){drawerFrom=document.activeElement;document.documentElement.style.overflow='hidden'}
  drawerR=r;renderDrawer();
  $$('#list article').forEach(function(a){a.firstChild.classList.toggle(C.rqOpen,a.getAttribute('data-id')===r.id)});
  if(!$('drawer').open)$('drawer').showModal();
  $('drawer-title').focus();
  $('drawer-body').scrollTop=0;
}
function closeDrawer(){if($('drawer').open)$('drawer').close()}
// Opening /admin/request/<id> directly (a shared link or a refresh).
function openRequestById(id,fromAddress){
  api('/api/admin/requests/'+id).then(function(b){
    if(b.status===401)return start();
    if(!b.row){toast(b.error||'Could not open that request',true);history.replaceState(null,'',pagePath(current,state.status));return}
    openRequest(b.row,fromAddress!==false);
  });
}
$('drawer').addEventListener('close',function(){drawerR=null;if(readPath().request)history.replaceState(null,'',pagePath(current,state.status));document.documentElement.style.overflow='';$$('#list button').forEach(function(n){n.classList.remove(C.rqOpen)});if(drawerFrom&&drawerFrom.isConnected)drawerFrom.focus()});
$('drawer').addEventListener('click',function(e){if(e.target===$('drawer'))closeDrawer()});
// After a change: redraw the panel and whatever page is underneath.
function redraw(r){
  if(drawerR&&drawerR.id===r.id)renderDrawer();
  loadStats();
  if(current==='requests')loadRequests();else if(current==='board')loadBoard();else if(current==='calendar')loadCalendar();else if(current==='jobs')loadJobs();
}
function sec(title,kids,extra){return el('section',{class:'rounded-lg border border-line bg-white px-4 py-3.5'+(extra?' '+extra:'')},[el('h3',{class:'mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase',text:title})].concat(kids))}
// A compact label | value row.
function row(label,value){if(!value)return null;return el('div',{class:'grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-1 text-sm'},[el('dt',{class:'text-[13px] text-muted',text:label}),el('dd',{class:'m-0 min-w-0 text-ink [overflow-wrap:anywhere]'},[value])])}
// Changing status sometimes needs a word first (emails the customer, or frees a booked time).
function statusAsk(r,to){
  var slot=slotOf(r),holding=function(s){return HOLDING.indexOf(s)>=0};
  if(r.status==='booked'&&to==='closed')return r.review_sent_at?{title:'Mark the job done?',text:'A review request was already sent to '+r.email+', so no email goes out this time.',ok:'Mark done'}:{title:'Mark the job done?',text:'Emails '+r.email+' a thank-you with buttons to review you on Google and Facebook.',ok:'Mark done & email'};
  if(to==='booked'&&slot&&r.confirmed_slot!==slot)return {title:'Confirm '+r.full_name+'’s appointment?',text:'Marks it Booked and emails '+r.email+' the confirmation for '+whenText(r)+'.',ok:'Confirm & email'};
  if(slot&&holding(r.status)&&!holding(to))return {title:'Move to '+label(to)+'?',text:'This frees '+whenText(r)+' for other customers. '+r.full_name+' is not emailed; to tell them, use Cancel appointment instead.',ok:'Move to '+label(to)};
  return null;
}
function renderDrawer(){
  var r=drawerR,edit=can('requests.edit');if(!r)return;
  // Header: tags, who and what, then the ways to act on it.
  var head=$('drawer-head');head.textContent='';
  var iconBtn='grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-2 transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-royal/30';
  var close=el('button',{type:'button',class:iconBtn,'aria-label':'Close',title:'Close',html:ICON.close,id:'drawer-close'});
  close.onclick=closeDrawer;
  var copy=el('button',{type:'button',class:iconBtn,'aria-label':'Copy link to this request',title:'Copy link',html:ICON.link});
  copy.onclick=function(){var link=location.origin+'/admin/request/'+r.id;(navigator.clipboard?navigator.clipboard.writeText(link):Promise.reject()).then(function(){toast('Link copied. Anyone on the team can open it.')},function(){window.prompt('Copy the link to this request:',link)})};
  var typeText=r.request_type==='urgent'?'Urgent':r.request_type==='quotation'?'Quotation':r.request_type==='appointment'?'Appointment':shortType(r);
  var tags=[pill(r.status,label(r.status)),r.request_type==='urgent'?el('span',{class:C.flag,text:'Urgent'}):el('span',{class:'inline-flex h-6 items-center rounded-full bg-[#eef1ff] px-2.5 text-xs font-semibold text-navy',text:typeText})];
  if(!techOnly&&r.action_clicked)tags.push(el('span',{class:'inline-flex h-6 items-center rounded-full bg-[#fff1d1] px-2.5 text-xs font-semibold text-[#7a4b00]',text:'Clicked '+r.action_clicked+' in email'}));
  if(!techOnly&&!r.email_sent)tags.push(el('span',{class:'inline-flex h-6 items-center rounded-full bg-[#fde4e4] px-2.5 text-xs font-semibold text-[#a10002]',text:'Team email not sent'}));
  head.appendChild(el('div',{class:'flex items-center gap-2'},[el('div',{class:'flex min-w-0 flex-1 flex-wrap items-center gap-1.5'},tags),copy,close]));
  // Focus lands on the name (no ring) instead of the first icon button.
  head.appendChild(el('h2',{class:'mt-2 truncate font-display text-xl font-semibold outline-none',id:'drawer-title',tabindex:'-1',autofocus:'',text:r.full_name}));
  head.appendChild(el('p',{class:'mt-0.5 text-[13px] text-muted',text:[r.service_name,r.vehicle,'Received '+fmt(r.created_at,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ('+ago(r.created_at)+')'].filter(Boolean).join(' · ')}));
  head.appendChild(el('div',{class:'mt-2.5 flex flex-wrap gap-2',id:'drawer-actions'},[
    el('a',{class:C.secondary+' '+C.small,href:'tel:'+r.phone,html:ICON.phone},[' Call']),
    el('a',{class:C.secondary+' '+C.small,href:'mailto:'+r.email,html:ICON.mail},[' Email'])]));

  // Body: the work on the left, status and people on the right (stays in view on desktop).
  var body=$('drawer-body');body.textContent='';
  var main=el('div',{class:'flex min-w-0 flex-col gap-3'}),side=el('div',{class:'flex min-w-0 flex-col gap-3 md:sticky md:top-0'});
  body.appendChild(el('div',{class:'grid items-start gap-3 p-3 sm:p-5 md:grid-cols-[minmax(0,1fr)_240px]'},[main,side]));

  // Next step: the appointment or the quote, whichever applies.
  var ap=apptBox(r),qb=techOnly?null:quoteBox(r);
  if(ap)main.appendChild(ap);
  if(qb)main.appendChild(qb);

  // Details: one card, three groups.
  var showTime=r.preferred_date&&!ap;
  var group=function(title,rows){rows=rows.filter(Boolean);return rows.length?el('div',{class:'min-w-0 border-t border-line pt-2 first:border-t-0 first:pt-0'},[el('h4',{class:'mb-0.5 text-[13px] font-semibold text-ink',text:title}),el('dl',{class:'m-0'},rows)]):null};
  main.appendChild(sec('Details',[el('div',{class:'flex flex-col gap-2'},[
    group('Customer',[
      row('Phone',el('a',{class:C.contact,href:'tel:'+r.phone},[r.phone])),
      row('Email',el('a',{class:C.contact,href:'mailto:'+r.email},[r.email])),
      techOnly?null:row('Heard about us',HEARD[r.heard_from]?HEARD[r.heard_from]+(r.heard_from_detail?': '+r.heard_from_detail:''):'')]),
    group('Vehicle and damage',[
      row('Vehicle',r.vehicle),
      row('VIN',r.vin_number),
      row('Plate No.',r.plate_number),
      row('Camera features',r.camera_features),
      row('Service',r.service_name),
      row('Damage',r.damage_text||''),
      r.estimate?row('Estimate shown',usdRange(r.estimate.total.low,r.estimate.total.high)):null]),
    group('Location',[
      row('Address',el('a',{class:C.contact,href:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(r.location),target:'_blank',rel:'noopener'},[r.location])),
      showTime?row('Requested time',whenText(r)):null,
      row('Request type',r.request_type_label)])])]));
  if(r.photo_count){
    var grid=el('div',{class:'grid grid-cols-4 gap-2 sm:grid-cols-6'});
    for(var n=1;n<=r.photo_count;n++){var src='/api/admin/requests/'+r.id+'/photos/'+n;
      grid.appendChild(el('a',{href:src,target:'_blank',rel:'noopener',class:'group block aspect-square overflow-hidden rounded-lg border border-line bg-canvas focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-royal/30','aria-label':'Open photo '+n+' full size'},[el('img',{src:src,alt:'Damage photo '+n+' from '+r.full_name,loading:'lazy',class:'size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]'})]))}
    main.appendChild(sec('Photos from the customer',[grid]));
  }
  if(r.message)main.appendChild(sec('Message from the customer',[el('p',{class:'whitespace-pre-wrap text-sm leading-relaxed',text:r.message})]));

  // Team notes, saved on their own (technicians can add notes to their jobs).
  if(edit||techOnly){
    var notes=el('textarea',{class:C.textarea+' min-h-[64px] text-sm','aria-label':'Team notes for '+r.full_name,maxlength:'2000',placeholder:'e.g. Called Tuesday, customer prefers mornings'});notes.value=r.notes||'';
    var nStatus=el('span',{class:C.saved,role:'status'});
    var nSave=el('button',{type:'button',class:C.secondary+' '+C.small,text:'Save notes'});
    nSave.onclick=function(){busy(nSave,true);say(nStatus,'','Saving…');api('/api/admin/requests/'+r.id,'PATCH',{notes:notes.value}).then(function(b){busy(nSave,false);if(b.status===401)return start();if(b.row){r.notes=b.row.notes;say(nStatus,'ok','Saved')}else say(nStatus,'bad',b.error||'Could not save')})};
    notes.oninput=function(){say(nStatus,'',notes.value!==(r.notes||'')?'Not saved yet':'')};
    main.appendChild(sec('Team notes',[notes,el('div',{class:'mt-2 flex items-center gap-3'},[nSave,nStatus])]));
  }else if(r.notes)main.appendChild(sec('Team notes',[el('p',{class:'whitespace-pre-wrap text-[15px]',text:r.notes})]));

  // Side: status (saves straight away), technicians, delete.
  if(edit){
    var select=el('select',{class:C.select,'aria-label':'Status for '+r.full_name,id:'drawer-status'});
    STATUSES.concat(STATUSES.indexOf(r.status)<0?[r.status]:[]).forEach(function(s){var o=el('option',{value:s,text:label(s)});if(s===r.status)o.selected=true;select.appendChild(o)});
    var sStatus=el('span',{class:C.saved+' mt-1.5 block',role:'status'});
    select.onchange=function(){var to=select.value,ask=statusAsk(r,to);
      if(to==='booked'&&slotOf(r)&&r.confirmed_slot!==slotOf(r)&&!hasTech(r)){select.value=r.status;say(sStatus,'bad','Assign a technician before confirming the appointment.');return}
      (ask?confirmBox(ask):Promise.resolve(true)).then(function(yes){
        if(!yes){select.value=r.status;return}
        select.disabled=true;say(sStatus,'','Saving…');
        api('/api/admin/requests/'+r.id,'PATCH',{status:to}).then(function(b){select.disabled=false;
          if(b.status===401)return start();
          if(!b.row){select.value=r.status;say(sStatus,'bad',b.error||'Could not save');return}
          Object.assign(r,b.row);toast(r.full_name+' moved to '+label(r.status)+emailNote(b.emailed,'confirmation',r.email)+emailNote(b.reviewed,'review request',r.email),b.emailed==='failed'||b.reviewed==='failed');redraw(r)})})};
    var statusBlock=[selectBox(select),sStatus];
  }else if(techOnly&&r.status==='booked'){
    var statusBlock=[pill(r.status,label(r.status))];
  }else var statusBlock=[pill(r.status,label(r.status))];
  // A booked job gets a one-click "Mark job done" at the top, for admins and technicians.
  if(techOnly&&r.status==='booked')$('drawer-actions').insertBefore(doneButton(r),$('drawer-actions').firstChild);
  side.appendChild(sec('Status',statusBlock.concat([el('h3',{class:'mt-3 mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted uppercase',id:'drawer-techs',text:'Technicians (required to confirm)'}),techOnly?el('p',{class:'text-sm font-semibold text-navy',text:(r.technician_names||[]).join(', ')||'No technician yet'}):techPicker(r,function(){redraw(r)})])));
  // Activity: what has happened to this request, oldest first.
  var events=[[r.created_at,'Request received'],[r.quote&&r.quote.sent_at,'Quote sent'],[r.quote_followup_at,'Quote follow-up sent'],[r.quote_accepted_at,'Customer booked from the quote'],[r.quote_declined_at,'Quote declined'],[r.rebook_sent_at,'Asked to pick a new time'],[r.review_sent_at,'Review request sent']].filter(function(x){return x[0]}).sort(function(a,b){return new Date(a[0])-new Date(b[0])});
  if(!techOnly)side.appendChild(sec('Activity',[el('ol',{class:'relative grid gap-3 border-l border-line pl-4'},events.map(function(x){return el('li',{class:'relative'},[el('span',{class:'absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-white bg-royal','aria-hidden':'true'}),el('span',{class:'block text-[13px] font-semibold text-ink',text:x[1]}),el('span',{class:'block text-xs text-muted',text:fmt(x[0],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})})])}))]));
  if(can('requests.delete')){
    var del=el('button',{class:'cursor-pointer self-start px-1 text-[13px] font-semibold text-[#a10002] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-royal/30',type:'button',text:'Delete this request'});
    del.onclick=function(){confirmBox({title:'Delete this request?',text:'The request from '+r.full_name+' will be removed for everyone. This cannot be undone.',ok:'Delete request',danger:true}).then(function(yes){if(!yes)return;busy(del,true);api('/api/admin/requests/'+r.id,'DELETE').then(function(b){busy(del,false);if(b.ok){toast('Request deleted');closeDrawer();redraw(r)}else toast(b.error||'Could not delete',true)})})};
    side.appendChild(del);
  }
}

function skeleton(){var list=$('list');list.textContent='';for(var i=0;i<4;i++)list.appendChild(el('div',{class:C.skel,'aria-hidden':'true'},[1,2,3,4,5].map(function(){return el('span',{class:C.skelBar})})))}
function loadRequests(){
  $('app-error').textContent='';
  if(!can('requests.view')){$('list').textContent='';$('list').appendChild(emptyState('No access to requests yet','Your account is set up, but it cannot view requests. Ask the superadmin to give you access.'));$('count').textContent='';$('prev').hidden=$('next').hidden=true;return}
  skeleton();
  api('/api/admin/requests?page='+state.page+(state.status?'&status='+state.status:'')+(state.q?'&q='+encodeURIComponent(state.q):'')).then(function(b){
    if(b.status===401)return start();
    var list=$('list');list.textContent='';
    if(!b.rows){$('app-error').textContent=b.error||'Could not load requests.';return}
    state.total=b.total||0;state.pageSize=b.pageSize;
    if(!b.rows.length)list.appendChild(state.q?emptyState('No matches for “'+state.q+'”','Try a name, phone number, vehicle or ZIP code.'):emptyState(state.status?'No '+state.status+' requests':'No requests yet',state.status?'Pick another status in the sidebar to see the rest.':'New requests from the website form appear here as soon as customers send them.'));
    b.rows.forEach(function(r){list.appendChild(requestItem(r))});
    $('count').textContent=state.total+' request'+(state.total===1?'':'s')+(state.q?' matching “'+state.q+'”':'');
    var pages=Math.max(1,Math.ceil(state.total/state.pageSize));
    $('page-label').textContent=pages>1?'Page '+state.page+' of '+pages:'';
    $('prev').hidden=$('next').hidden=pages<=1;
    $('prev').disabled=state.page<=1;$('next').disabled=state.page>=pages;
  });
}
var searchTimer=null;
function onSearch(e){var v=e.target.value;$('search').value=v;$('search-mobile').value=v;clearTimeout(searchTimer);searchTimer=setTimeout(function(){var q=v.trim();if(current!=='requests'){go('requests','')}state.q=q;state.page=1;loadRequests()},300)}
$('search').addEventListener('input',onSearch);$('search-mobile').addEventListener('input',onSearch);
$('prev').onclick=function(){state.page--;loadRequests()};
$('next').onclick=function(){state.page++;loadRequests()};

// ---- team ----
function syncNewRole(){var role=$('new-role').value;$('role-help').textContent=ROLE_HELP[role];var custom=role==='custom';$('new-perms').hidden=!custom;if(custom&&!$('new-perms').children.length)permBoxes($('new-perms'),['requests.view'])}
$('new-role').onchange=syncNewRole;
$('invite-form').onsubmit=function(e){e.preventDefault();var btn=this.querySelector('[type=submit]');$('invite-note').textContent='';$('team-error').textContent='';
  if(!$('new-email').value){$('team-error').textContent='Enter the email address to invite.';$('new-email').focus();return}
  busy(btn,true);
  api('/api/admin/team/invites','POST',{email:$('new-email').value,role:$('new-role').value,permissions:chosen($('new-perms'))}).then(function(b){busy(btn,false);
    if(b.invite){$('new-email').value='';if(b.emailed){$('invite-note').className=C.alertOk;$('invite-note').textContent='Invite sent to '+b.invite.email+'.'}else{$('invite-note').className=C.alertInfo;$('invite-note').textContent='The email could not be sent. Copy this link and send it to them yourself:';$('invite-note').appendChild(el('div',{class:C.copy,text:b.link}))}loadTeam(true)}
    else $('team-error').textContent=b.error||'Could not send the invite.'})};
function access(u){return u.role==='superadmin'?'Full access':(u.permissions.map(function(p){return LABELS[p]}).join(', ')||'No access')}
function memberRow(u,myId){
  var row=el('article',{class:C.member},[
    el('div',{class:'flex min-w-0 items-center gap-3'},[el('span',{class:C.avatar,text:initials(u.email)}),el('span',{class:'min-w-0'},[el('span',{class:C.main,text:u.email}),el('span',{class:'mt-1 flex items-center gap-1.5 text-[13px] text-muted'},[roleChip(u.role),u.id===myId?'You':''])])]),
    el('div',{},[el('span',{class:C.labelSm,text:'Access: '}),el('span',{class:'text-[13px] text-muted',text:access(u)})]),
    el('div',{},[pill(u.active?'active':'off',u.active?'Active':'Deactivated')]),
    el('div',{},[el('span',{class:C.labelSm,text:'Last sign-in: '}),el('span',{class:'text-[13px] text-muted',text:u.last_login_at?fmt(u.last_login_at):'Never'})])]);
  if(u.role==='superadmin'||u.id===myId){row.appendChild(el('div',{class:C.memberNote,text:u.role==='superadmin'?'Owner account':'Your account'}));return row}
  var status=el('span',{class:C.saved,role:'status'});
  var role=el('select',{class:C.select+' min-h-9 min-w-[124px] py-1.5','aria-label':'Role for '+u.email});roleOptions(role,u.role);
  var box=el('div',{class:C.perms,hidden:u.role!=='custom'?'':false});permBoxes(box,u.permissions);
  role.onchange=function(){box.hidden=role.value!=='custom'};
  var save=el('button',{class:C.secondary+' '+C.small,type:'button',text:'Save role'});
  save.onclick=function(){confirmBox({title:'Change access for '+u.email+'?',text:'They will have '+cap(role.value)+' access from their next click.',ok:'Change access'}).then(function(yes){if(!yes)return;busy(save,true);api('/api/admin/team/users/'+u.id,'PATCH',{role:role.value,permissions:chosen(box)}).then(function(b){busy(save,false);if(b.user){toast('Access updated for '+u.email);loadTeam()}else say(status,'bad',b.error||'Could not save')})})};
  var toggle=el('button',{class:(u.active?C.dangerSoft:C.secondary)+' '+C.small,type:'button',text:u.active?'Deactivate':'Reactivate'});
  toggle.onclick=function(){confirmBox(u.active?{title:'Deactivate '+u.email+'?',text:'They are signed out right away and cannot sign in until reactivated.',ok:'Deactivate',danger:true}:{title:'Reactivate '+u.email+'?',text:'They can sign in again with their existing password.',ok:'Reactivate'}).then(function(yes){if(!yes)return;busy(toggle,true);api('/api/admin/team/users/'+u.id,'PATCH',{active:!u.active}).then(function(b){busy(toggle,false);if(b.user){toast(u.active?u.email+' deactivated':u.email+' reactivated');loadTeam()}else say(status,'bad',b.error||'Could not save')})})};
  row.appendChild(el('div',{class:C.memberActions},[selectBox(role),save,toggle,status]));row.appendChild(box);return row;
}
function loadTeam(keepNote){
  if(!keepNote)$('invite-note').textContent='';$('team-error').textContent='';
  if(!$('new-role').options.length){roleOptions($('new-role'),'viewer');syncNewRole()}
  api('/api/admin/team').then(function(b){
    if(b.status===401)return start();
    if(!b.users){$('team-error').textContent=b.error||'Could not load the team.';return}
    var users=$('users');users.textContent='';b.users.forEach(function(u){users.appendChild(memberRow(u,b.me))});
    $('users-count').textContent=b.users.length;
    var inv=$('invites');inv.textContent='';$('invites-count').textContent=b.invites.length||'';
    if(!b.invites.length)inv.appendChild(emptyState('No pending invites','Invites you send appear here until the person creates their account or the link expires.'));
    b.invites.forEach(function(i){var revoke=el('button',{class:C.secondary+' '+C.small,type:'button',text:'Cancel invite'});revoke.onclick=function(){confirmBox({title:'Cancel the invite for '+i.email+'?',text:'The link in their email will stop working.',ok:'Cancel invite',danger:true}).then(function(yes){if(!yes)return;busy(revoke,true);api('/api/admin/team/invites/'+i.id,'DELETE').then(function(){toast('Invite cancelled');loadTeam()})})};
      inv.appendChild(el('article',{class:C.inviteItem},[el('span',{class:C.main,text:i.email}),el('span',{},[roleChip(i.role)]),el('span',{class:'text-[13px] text-muted',text:'Expires '+fmt(i.expires_at,{month:'short',day:'numeric'})}),revoke]))});
  });
}

// ---- profile ----
function renderProfile(){
  $('profile-avatar').textContent=initials(me.email);$('profile-email').textContent=me.email;
  $('profile-chip').textContent='';$('profile-chip').appendChild(roleChip(me.role));
  $('profile-since').textContent=me.createdAt?fmt(me.createdAt,{month:'long',day:'numeric',year:'numeric'}):'Not recorded';
  $('profile-last').textContent=me.lastLoginAt?fmt(me.lastLoginAt,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Not recorded';
  var p=$('profile-perms');p.textContent='';me.permissions.forEach(function(x){p.appendChild(el('span',{class:C.role+' '+C.roleOther+' normal-case',text:LABELS[x]}))});if(!me.permissions.length)p.textContent='No access yet';
  var sup=me.role==='superadmin';$('password-fields').hidden=sup;$('password-error').textContent='';
  $('password-help').textContent=sup?'The superadmin password is set in Netlify (ADMIN_PASSWORD). Change it there and redeploy.':'Other devices are signed out when you change it.';
}
$('password-form').onsubmit=function(e){e.preventDefault();var btn=this.querySelector('[type=submit]');$('password-error').textContent='';
  if($('pw-new').value!==$('pw-confirm').value){$('password-error').textContent='The new passwords do not match.';return}
  busy(btn,true);api('/api/admin/password/change','POST',{current:$('pw-current').value,password:$('pw-new').value}).then(function(b){busy(btn,false);if(b.ok){['pw-current','pw-new','pw-confirm'].forEach(function(i){$(i).value=''});toast('Password updated. Other devices were signed out.')}else $('password-error').textContent=b.error||'Could not change the password.'})};

// ---- settings ----
function applyPrefs(){$('list').setAttribute('data-compact',String(prefs.compact))}
function renderSettings(){$('set-compact').checked=prefs.compact;$('set-refresh').checked=prefs.refresh;$('set-home').value=prefs.home}
$('set-compact').onchange=function(){prefs.compact=this.checked;localStorage.setItem('tmi-admin-compact',prefs.compact?'1':'0');applyPrefs();toast(prefs.compact?'Compact rows on':'Compact rows off')};
$('set-refresh').onchange=function(){prefs.refresh=this.checked;localStorage.setItem('tmi-admin-refresh',prefs.refresh?'1':'0');startRefresh();toast(prefs.refresh?'Auto-refresh on':'Auto-refresh off')};
$('set-home').onchange=function(){prefs.home=this.value;localStorage.setItem('tmi-admin-home',prefs.home);toast('Start page saved')};
// Settings menu: jump to a section and highlight the one in view.
(function(){
  var links=[].slice.call(document.querySelectorAll('#set-nav .set-link'));
  var mark=function(id){links.forEach(function(b){var on=b.getAttribute('data-target')===id;b.setAttribute('aria-current',on?'true':'false')})};
  var hold=0;
  links.forEach(function(b){b.onclick=function(){var t=$(b.getAttribute('data-target'));mark(t.id);hold=Date.now()+1200;t.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}});
  mark('schedule-card');
  if('IntersectionObserver' in window){var io=new IntersectionObserver(function(es){if(Date.now()<hold)return;es.forEach(function(e){if(e.isIntersecting)mark(e.target.id)})},{rootMargin:'0px 0px -65% 0px'});
    links.forEach(function(b){io.observe($(b.getAttribute('data-target')))})}
})();
$('revoke-others').onclick=function(){var b0=this;confirmBox({title:'Sign out other devices?',text:'Every other browser using your account is signed out. You stay signed in here.',ok:'Sign out others',danger:true}).then(function(yes){if(!yes)return;busy(b0,true);api('/api/admin/sessions/others','DELETE').then(function(b){busy(b0,false);if(b.ok)toast(b.signedOut?'Signed out '+b.signedOut+' other session'+(b.signedOut===1?'':'s'):'No other devices were signed in');else toast(b.error||'Could not sign out other devices',true)})})};

// ---- appointment actions (request detail) ----
var HOLDING=['new','contacted','booked'],schedCache=null;
function slotOf(r){return r.preferred_date&&r.preferred_window?r.preferred_date+'|'+r.preferred_window:''}
function whenText(r){return fmt(r.preferred_date+'T12:00:00Z',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})+', '+(r.window_label||'')}
function emailNote(emailed,what,to){return emailed==='sent'?' · '+cap(what)+' emailed to '+to:emailed==='failed'?' · but the '+what+' email could not be sent':emailed==='off'?' · email is not set up, so the customer was not emailed':''}
function afterAppt(r,b,message,what){
  if(b.status===401)return start();
  if(!b.row){toast(b.error||'Could not save',true);return false}
  Object.assign(r,b.row);toast(message+emailNote(b.emailed,what,r.email),b.emailed==='failed');
  // Update the open request where it is, so it doesn't vanish from a filtered list.
  redraw(r);return true;
}
// Confirming emails the customer their technician, so one must be assigned first.
function doneButton(r,small){
  var b=el('button',{type:'button',class:C.primary+' '+C.small+(small?' !px-2.5 !py-1 !text-xs':''),text:small?'Mark done':'Mark job done'});
  b.onclick=function(e){e.stopPropagation();confirmBox(statusAsk(r,'closed')).then(function(yes){if(!yes)return;busy(b,true);
    api('/api/admin/requests/'+r.id,'PATCH',{status:'closed'}).then(function(res){busy(b,false);if(res.status===401)return start();
      if(!res.row){toast(res.error||'Could not save',true);return}Object.assign(r,res.row);toast(r.full_name+' marked done'+emailNote(res.reviewed,'review request',r.email),res.reviewed==='failed');redraw(r)})})};
  b.onpointerdown=function(e){e.stopPropagation()};
  return b;
}
// The message shows inside the panel (a toast would sit behind the open panel).
function hasTech(r,where){if((r.technician_ids||[]).length)return true;
  if(where){where.textContent='Assign a technician before confirming the appointment.';where.hidden=false}
  var t=$('drawer-techs');if(t){t.scrollIntoView({block:'center',behavior:'smooth'});t.classList.add('!text-[#a10002]')}return false}
function apptBox(r){
  if(!slotOf(r)&&r.rebook_sent_at&&HOLDING.indexOf(r.status)>=0)return el('div',{class:'rounded-lg border border-[#f3d48a] bg-[#fff8e6] px-4 py-3.5'},[el('span',{class:'block text-xs font-semibold tracking-[0.08em] text-[#8a5a00] uppercase',text:'Waiting for a new time'}),el('p',{class:'mt-1 text-[13px] text-[#5c4200]',text:'We emailed '+(r.email||'the customer')+' a link to pick a new time on '+fmt(r.rebook_sent_at,{month:'short',day:'numeric'})+'. You can also call them and set a time with Change time once they choose.'})]);
  if(!slotOf(r)||HOLDING.indexOf(r.status)<0)return null;
  if(techOnly)return el('div',{class:'rounded-xl border border-line bg-white p-4'},[el('span',{class:'block text-xs font-semibold tracking-[0.08em] text-muted uppercase',text:'Appointment'}),el('span',{class:'mt-0.5 block font-semibold',text:whenText(r)})]);
  var booked=r.status==='booked',slot=slotOf(r);
  var notes=[booked?(r.confirmed_slot===slot?'Confirmation emailed.':'Confirmed. No confirmation email sent for this time.'):'Not confirmed yet. Confirming emails the customer.'];
  if(booked&&r.reminder_sent_for===slot)notes.push('Reminder sent.');
  var buttons=el('div',{class:'mt-3 flex flex-wrap gap-2'});
  var needTech=el('p',{class:'mt-2 rounded-md bg-[#fde4e4] px-3 py-2 text-[13px] font-semibold text-[#a10002]',role:'alert',hidden:true});
  if(!booked){var ok=el('button',{type:'button',class:C.primary+' '+C.small,text:'Confirm & email'});
    ok.onclick=function(){if(!hasTech(r,needTech))return;confirmBox({title:'Confirm this appointment?',text:'Marks the request Booked and emails '+r.email+' the confirmation for '+whenText(r)+'.',ok:'Confirm & email'}).then(function(yes){if(!yes)return;busy(ok,true);api('/api/admin/requests/'+r.id,'PATCH',{status:'booked'}).then(function(b){busy(ok,false);afterAppt(r,b,'Appointment confirmed','confirmation')})})};
    buttons.appendChild(ok)}
  if(booked)buttons.appendChild(doneButton(r));
  var mv=el('button',{type:'button',class:C.secondary+' '+C.small,text:'Change time'});mv.onclick=function(){openMove(r)};buttons.appendChild(mv);
  var un=el('button',{type:'button',class:C.secondary+' '+C.small,text:'Time unavailable'});un.onclick=function(){openUnavail(r)};buttons.appendChild(un);
  var cx=el('button',{type:'button',class:C.dangerSoft+' '+C.small,text:'Cancel appointment'});
  cx.onclick=function(){confirmBox({title:'Cancel this appointment?',text:'The request is marked Done and '+whenText(r)+' becomes free again. '+r.full_name+' gets an email saying it is cancelled.',ok:'Cancel appointment',danger:true}).then(function(yes){if(!yes)return;busy(cx,true);api('/api/admin/requests/'+r.id+'/cancel','POST',{}).then(function(b){busy(cx,false);afterAppt(r,b,'Appointment cancelled','cancellation')})})};
  buttons.appendChild(cx);
  return el('div',{class:'rounded-lg border border-line bg-white px-4 py-3.5'},[
    el('div',{class:'flex items-start justify-between gap-3'},[
      el('span',{class:'min-w-0'},[el('span',{class:'block text-xs font-semibold tracking-[0.08em] text-muted uppercase',text:'Appointment'}),el('span',{class:'mt-0.5 block font-semibold',text:whenText(r)})]),
      pill(booked?'booked':'contacted',booked?'Confirmed':'Requested')]),
    el('p',{class:'mt-1 text-[13px] text-muted',text:notes.join(' ')}),buttons,needTech]);
}
function scheduleNow(){return schedCache?Promise.resolve(schedCache):api('/api/admin/schedule').then(function(b){if(b.schedule)schedCache=b.schedule;return schedCache})}
var moving=null;
function moveOptions(){
  var sel=$('move-window'),d=$('move-date').value,keep=sel.value;sel.textContent='';
  var sc=schedCache;if(!sc)return;
  var taken=[];
  var fill=function(){sel.textContent='';sc.windows.forEach(function(w){var id=w.start.replace(':','')+'-'+w.end.replace(':','');var held=taken.indexOf(id)>=0;
    var o=el('option',{value:id,text:w.name+' ('+clock(mins(w.start))+' to '+clock(mins(w.end))+')'+(held?' · taken':'')});if(held)o.disabled=true;sel.appendChild(o)});
    var pick=keep&&!(sel.querySelector('option[value="'+keep+'"]')||{}).disabled?keep:'';if(!pick){var first=sel.querySelector('option:not([disabled])');pick=first?first.value:''}sel.value=pick;
    $('move-note').textContent=!d?'':!openDay(d,sc)?'This day is outside the booking schedule. You can still book it.':taken.length>=sc.windows.length?'Every window on this day is taken.':''};
  fill();
  if(!d)return;
  api('/api/admin/appointments?from='+d+'&to='+d).then(function(b){if(!b.rows||$('move-date').value!==d)return;
    taken=b.rows.filter(function(x){return x.id!==moving.id}).map(function(x){return x.preferred_window});fill()});
}
function openMove(r){
  moving=r;$('move-error').textContent='';$('move-note').textContent='';
  $('move-text').textContent=r.full_name+' · now '+whenText(r)+'.'+(r.status==='booked'?' They get an email with the new time.':' Not confirmed yet, so no email is sent.');
  $('move-date').min=todayCentral();$('move-date').value=r.preferred_date;
  scheduleNow().then(function(){$('move-window').value=r.preferred_window;moveOptions();$('move-window').value=r.preferred_window;$('move').showModal();$('move-date').focus()});
}
$('move-date').onchange=moveOptions;
$('move-cancel').onclick=function(){$('move').close()};
var unavailFor=null;
function unavailLabel(){var other=$('unavail-reason').value==='other';$('unavail-note-label').textContent=other?'Reason the customer sees (required)':'Add a note for the customer (optional)'}
$('unavail-reason').onchange=unavailLabel;
function openUnavail(r){unavailFor=r;$('unavail-error').textContent='';$('unavail-reason').value='emergency';$('unavail-note').value='';unavailLabel();
  $('unavail-text').textContent=r.full_name+' · '+whenText(r)+'.';$('unavail').showModal();$('unavail-reason').focus()}
$('unavail-cancel').onclick=function(){$('unavail').close()};
$('unavail-form').onsubmit=function(e){e.preventDefault();var b=$('unavail-ok'),r=unavailFor,note=$('unavail-note').value.trim();
  if($('unavail-reason').value==='other'&&!note){$('unavail-error').textContent='Write the reason the customer will see.';$('unavail-note').focus();return}
  busy(b,true);$('unavail-error').textContent='';
  api('/api/admin/requests/'+r.id+'/unavailable','POST',{reason:$('unavail-reason').value,note:note}).then(function(res){busy(b,false);
    if(!res.row){$('unavail-error').textContent=res.error||'Could not save';return}
    $('unavail').close();Object.assign(r,res.row);toast('Time freed'+emailNote(res.emailed,'new-time link',r.email),res.emailed==='failed');redraw(r)})};
$('move-form').onsubmit=function(e){e.preventDefault();
  var d=$('move-date').value,w=$('move-window').value;
  if(!d||!w){$('move-error').textContent='Choose a day and a time window.';return}
  var b=$('move-ok');busy(b,true);$('move-error').textContent='';
  api('/api/admin/requests/'+moving.id+'/reschedule','POST',{date:d,window:w}).then(function(res){busy(b,false);
    if(res.status===401)return start();
    if(!res.row){$('move-error').textContent=res.error||'Could not change the time.';return}
    $('move').close();afterAppt(moving,res,'Time changed','new time');
  })};

// ---- quotations (request detail) ----
function usd(c){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format((c||0)/100)}
function usdRange(a,b){return a===b?usd(a):usd(a)+' to '+usd(b)}
function quoteBox(r){
  if(r.request_type!=='quotation'&&!r.quote)return null;
  var q=r.quote,wrap=el('div',{class:'rounded-lg border border-line bg-white px-4 py-3.5'});
  var head=el('div',{class:'flex items-start justify-between gap-3'},[el('span',{},[el('span',{class:'block text-xs font-semibold tracking-[0.08em] text-muted uppercase',text:'Quotation'}),el('span',{class:'mt-0.5 block font-semibold',text:q?usd(q.total_cents):'Not sent yet'})]),
    r.quote_accepted_at?pill('booked','Accepted'):r.quote_declined_at?pill('closed','Declined'):q&&q.sent_at?pill('contacted','Sent'):null]);
  wrap.appendChild(head);
  if(q&&q.sent_at&&r.quote_declined_at)wrap.appendChild(el('p',{class:'mt-1 text-[13px] text-muted',text:'The customer declined on '+fmt(r.quote_declined_at,{month:'short',day:'numeric'})+'.'}));
  else if(q&&q.sent_at)wrap.appendChild(el('p',{class:'mt-1 text-[13px] text-muted',text:r.quote_accepted_at?'The customer booked from this quote on '+fmt(r.quote_accepted_at,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'. Confirm the time in the Appointment box.':'Sent '+fmt(q.sent_at,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+(q.sent_by?' by '+q.sent_by:'')+'. The customer books from the link in the email. If they haven’t booked after 3 days, they get one reminder.'}));
  var edit=can('requests.edit')&&!r.quote_accepted_at&&r.request_type==='quotation'&&HOLDING.indexOf(r.status)>=0;
  if(!edit){
    if(q)wrap.appendChild(el('ul',{class:'mt-3 divide-y divide-line text-sm'},q.items.map(function(i){return el('li',{class:'flex justify-between gap-3 py-1.5'},[el('span',{text:i.label}),el('span',{class:'tabular-nums',text:usd(i.cents)})])})));
    return wrap;
  }
  var rows=(q?q.items.map(function(i){return {label:i.label,amount:(i.cents/100).toFixed(2)}}):[{label:r.service_name,amount:''}]);
  var list=el('div',{class:'mt-3 grid gap-2'}),total=el('span',{class:'font-semibold tabular-nums'});
  var note=el('textarea',{class:C.textarea+' min-h-[64px]','aria-label':'Note for the customer',maxlength:'1000',placeholder:'Optional note, e.g. includes mobile visit and calibration'});note.value=q?q.note||'':'';
  var err=el('p',{class:C.alert+' mt-2',role:'alert'});
  function sum(){var t=rows.reduce(function(n,x){var v=Number(String(x.amount).split('$').join('').split(',').join('').trim());return n+(isFinite(v)?Math.round(v*100):0)},0);total.textContent=usd(t)}
  function draw(){list.textContent='';rows.forEach(function(x,i){
    var lab=el('input',{class:C.input+' min-h-10',type:'text',maxlength:'120',value:x.label,'aria-label':'Line '+(i+1)+' description',placeholder:'e.g. Windshield replacement'});lab.oninput=function(){x.label=lab.value};
    var amt=el('input',{class:C.input+' min-h-10 pl-6 text-right tabular-nums',type:'text',inputmode:'decimal',value:x.amount,'aria-label':'Line '+(i+1)+' price in dollars',placeholder:'0.00'});amt.oninput=function(){x.amount=amt.value;sum()};
    var del=el('button',{type:'button',class:C.schedIconBtn+' size-10','aria-label':'Remove line '+(i+1),html:ICON.close});del.disabled=rows.length<2;del.onclick=function(){rows.splice(i,1);draw()};
    list.appendChild(el('div',{class:'grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-center gap-2'},[lab,el('span',{class:'relative block'},[el('span',{class:'pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted',text:'$'}),amt]),del]))});sum()}
  draw();
  var add=el('button',{type:'button',class:C.secondary+' '+C.small,text:'+ Add line'});add.onclick=function(){rows.push({label:'',amount:''});draw();var ins=$$('input[type=text]',list);ins[ins.length-2].focus()};
  var send=el('button',{type:'button',class:C.primary+' '+C.small,text:q?'Update & resend':'Send quotation'});
  send.onclick=function(){err.textContent='';
    confirmBox({title:q?'Send the updated quote?':'Send this quote?',text:'Emails '+r.email+' the breakdown ('+total.textContent+') with a link to book their appointment.'+(q?' The link in the earlier email stops working.':''),ok:q?'Update & resend':'Send quote'}).then(function(yes){if(!yes)return;busy(send,true);
      api('/api/admin/requests/'+r.id+'/quote','POST',{items:rows,note:note.value}).then(function(b){busy(send,false);
        if(b.status===401)return start();
        if(!b.row){err.textContent=(b.errors||[b.error||'Could not send the quote.']).join(' ');return}
        Object.assign(r,b.row);toast('Quote '+(b.emailed==='sent'?'emailed to '+r.email:b.emailed==='failed'?'saved, but the email could not be sent. Copy the link instead':'saved. Email is not set up; copy the link instead'),b.emailed!=='sent');
        redraw(r)})})};
  var buttons=el('div',{class:'mt-3 flex flex-wrap gap-2'},[send]);
  // Fill the lines from the owner's price book (the high end of each range; adjust before sending).
  var fill=el('button',{type:'button',class:C.secondary+' '+C.small,text:'Fill from price book'});
  fill.onclick=function(){busy(fill,true);api('/api/admin/requests/'+r.id+'/estimate').then(function(b){busy(fill,false);
    if(b.status===401)return start();
    var e=b.estimate;if(!e){toast('No matching prices in the price book for this request. Add them in Settings, Price book.',true);return}
    rows=e.lines.map(function(l){return {label:l.label,amount:(l.high/100).toFixed(2)}});
    if(e.tax&&e.tax.rate)rows.push({label:'Tax ('+e.tax.rate+'%)',amount:(e.tax.high/100).toFixed(2)});
    draw();toast('Filled from the price book, using the high end of each range. Check the lines before sending.')})};
  buttons.appendChild(fill);
  if(r.quote_link){var cp=el('button',{type:'button',class:C.secondary+' '+C.small,text:'Copy booking link'});cp.onclick=function(){(navigator.clipboard?navigator.clipboard.writeText(r.quote_link):Promise.reject()).then(function(){toast('Booking link copied')},function(){window.prompt('Copy the booking link:',r.quote_link)})};buttons.appendChild(cp)}
  wrap.appendChild(list);
  wrap.appendChild(el('div',{class:'mt-2 flex items-center justify-between gap-2'},[add,el('span',{class:'text-sm'},['Total ',total])]));
  wrap.appendChild(el('label',{class:'mt-3 block'},[el('span',{class:C.label,text:'Note (optional)'}),note]));
  if(q&&q.sent_at){var dec=el('button',{type:'button',class:C.dangerSoft+' '+C.small,text:'Customer declined'});
    dec.onclick=function(){confirmBox({title:'Mark the quote as declined?',text:'Moves '+r.full_name+' to Done so it leaves the open work. No email is sent, and the booking link stops working.',ok:'Mark declined',danger:true}).then(function(yes){if(!yes)return;busy(dec,true);
      api('/api/admin/requests/'+r.id+'/quote/decline','POST',{}).then(function(b){busy(dec,false);if(b.status===401)return start();if(!b.row){err.textContent=b.error||'Could not save';return}Object.assign(r,b.row);toast('Quote marked declined');redraw(r)})})};
    buttons.appendChild(dec)}
  if(q&&q.sent_at&&r.quote_followup_at)wrap.appendChild(el('p',{class:'mt-2 text-[13px] text-muted',text:'Follow-up sent '+fmt(r.quote_followup_at,{month:'short',day:'numeric'})+'.'}));
  wrap.appendChild(err);wrap.appendChild(buttons);
  return wrap;
}

// ---- technicians ----
var techCache=null,HEARD={website:'Website or Google search',facebook:'Facebook page',referral:'Referral',other:'Other'};
function loadTechs(){return api('/api/admin/technicians').then(function(b){if(b.technicians)techCache=b.technicians;return techCache})}
function techAvatars(r){
  var names=r.technician_names||[];if(!names.length)return null;
  return el('span',{class:'flex min-w-0 -space-x-1.5',title:names.join(', '),'aria-label':'Technicians: '+names.join(', ')},names.slice(0,3).map(function(n){return el('span',{class:'grid size-6 shrink-0 place-items-center rounded-full bg-navy text-[10px] font-bold text-white ring-2 ring-white',text:initials(n)})}).concat(names.length>3?[el('span',{class:'grid size-6 place-items-center rounded-full bg-[#e7ebff] text-[10px] font-bold text-navy ring-2 ring-white',text:'+'+(names.length-3)})]:[]));
}
function techPicker(r,refresh){
  var wrap=el('fieldset',{class:'min-w-0'},[el('legend',{class:'sr-only',text:'Technicians for '+r.full_name}),null]);
  var list=el('div',{class:'mt-2.5 flex flex-wrap gap-2'});wrap.appendChild(list);
  var status=el('span',{class:C.saved+' mt-1.5 block',role:'status'});wrap.appendChild(status);
  if(!techCache){list.appendChild(el('span',{class:'text-[13px] text-muted',text:'Loading team…'}));loadTechs().then(function(){if(techCache)refresh()});return wrap}
  var chosen=(r.technician_ids||[]).slice();
  var people=techCache.filter(function(t){return t.active||chosen.indexOf(t.id)>=0});
  if(!people.length)list.appendChild(el('span',{class:'text-[13px] text-muted',text:'No technicians yet. Add them in Settings.'}));
  people.forEach(function(t){
    var cb=el('input',{type:'checkbox',class:'sr-only'});cb.checked=chosen.indexOf(t.id)>=0;
    cb.onchange=function(){
      var ids=$$('input',list).map(function(x,i){return x.checked?people[i].id:null}).filter(Boolean);
      $$('input',list).forEach(function(x){x.disabled=true});say(status,'','Saving…');
      api('/api/admin/requests/'+r.id,'PATCH',{technicians:ids}).then(function(b){
        if(b.status===401)return start();
        if(!b.row){$$('input',list).forEach(function(x){x.disabled=false});cb.checked=!cb.checked;say(status,'bad',b.error||'Could not save');return}
        Object.assign(r,b.row);toast(r.technician_names.length?'Assigned '+r.technician_names.join(', ')+' to '+r.full_name:'No technician on '+r.full_name+' now');
        refresh();
      })};
    list.appendChild(el('label',{class:C.schedDay+' h-8! gap-1.5 px-2.5 text-[13px]'},[cb,el('span',{class:'grid size-5 place-items-center rounded-full bg-[#e7ebff] text-[9px] font-bold text-navy',text:initials(t.name),'aria-hidden':'true'}),el('span',{text:t.name+(t.active?'':' (removed)')})]));
  });
  if(!can('requests.edit'))$$('input',list).forEach(function(x){x.disabled=true});
  return wrap;
}

// ---- board (drag cards between status columns) ----
var board={cols:{},totals:{},q:'',tab:'new'},drag=null;
var COL_NAMES=STATUS_LABEL;
function loadBoard(){
  $('board-hint').textContent=can('requests.edit')?'Drag a card to another column, or use Move to on the card. On a phone, pick a status tab and use Move to.':'You can view the board. Moving cards needs edit access.';
  $('board-error').textContent='';$('board').setAttribute('aria-busy','true');
  Promise.all(STATUSES.map(function(s){return api('/api/admin/requests?status='+s)})).then(function(res){
    $('board').removeAttribute('aria-busy');
    if(res.some(function(b){return b.status===401}))return start();
    var bad=res.filter(function(b){return !b.rows})[0];if(bad){$('board-error').textContent=bad.error||'Could not load the board.';return}
    STATUSES.forEach(function(s,i){board.cols[s]=res[i].rows;board.totals[s]=res[i].total});
    renderBoard();
  });
}
function boardMatch(r){var q=board.q;if(!q)return true;return [r.full_name,r.phone,r.email,r.vehicle,r.location,r.service_name].join(' ').toLowerCase().indexOf(q)>=0}
function boardCard(r){
  var edit=can('requests.edit'),slot=slotOf(r);
  var move=null;
  if(edit){move=el('select',{class:C.bMove,'aria-label':'Move '+r.full_name+' to'},[el('option',{value:'',text:'Move to…'})].concat(STATUSES.filter(function(s){return s!==r.status}).map(function(s){return el('option',{value:s,text:COL_NAMES[s]})})));
    move.onclick=function(e){e.stopPropagation()};move.onpointerdown=function(e){e.stopPropagation()};
    move.onchange=function(){var to=move.value;move.value='';if(to)moveCard(r,to)}}
  var card=el('article',{class:C.bCard+(edit?' '+C.bCardDrag:''),tabindex:'0','data-id':r.id,title:'Open, or drag to another column'},[
    el('div',{class:'flex items-start justify-between gap-2'},[
      el('span',{class:'min-w-0'},[el('span',{class:'block truncate text-sm font-semibold',text:r.full_name}),el('span',{class:'block truncate text-xs text-muted',text:r.service_name})]),
      r.request_type==='urgent'?el('span',{class:C.flag+' shrink-0',text:'Urgent'}):null]),
    el('p',{class:'mt-1.5 truncate text-[13px] text-ink-2',text:r.vehicle}),
    el('p',{class:'truncate text-xs text-muted',text:r.location}),
    r.photo_count?el('p',{class:'mt-1.5 text-xs font-semibold text-muted',text:r.photo_count+' photo'+(r.photo_count===1?'':'s')}):null,
    r.request_type==='quotation'&&r.quote&&r.quote.sent_at?el('p',{class:'mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md bg-[#fff7dc] px-2 py-1 text-xs font-semibold text-[#7a4b00]',text:'Quote sent · '+usd(r.quote.total_cents)}):null,
    slot?el('p',{class:'mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold '+(r.status==='booked'?'bg-[#ddf4e6] text-[#0b6b34]':'bg-[#eef1ff] text-navy')},[el('span',{class:'shrink-0',html:ICON.calendar}),el('span',{class:'truncate',text:fmt(r.preferred_date+'T12:00:00Z',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'})+' · '+(r.window_time||'')})]):null,
    el('div',{class:'mt-2 flex items-center justify-between gap-2 border-t border-line pt-2'},[
      techAvatars(r)||el('span',{class:'shrink-0 text-xs text-muted',text:ago(r.created_at)}),
      edit&&r.status==='booked'?doneButton(r,true):null,
      move?el('span',{class:'relative block w-28'},[move,el('span',{class:'pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-muted',html:ICON.chev})]):null])]);
  card.onclick=function(){if(card._dragged){card._dragged=false;return}openRequest(r)};
  card.onkeydown=function(e){if(e.key==='Enter'&&e.target===card){e.preventDefault();openRequest(r)}};
  if(edit)card.onpointerdown=function(e){dragStart(e,card,r)};
  return card;
}
// Phones and tablets: status tabs show one column at a time (no sideways scrolling or dragging).
function renderBoardTabs(){
  var box=$('board-tabs');box.textContent='';
  STATUSES.forEach(function(s){var on=board.tab===s,n=board.totals[s]||0;
    var b=el('button',{type:'button',role:'tab','aria-selected':on?'true':'false','data-tab':s,class:'flex min-h-11 min-w-0 cursor-pointer flex-col items-center justify-center rounded-lg px-1 py-1 text-[12px] font-semibold leading-tight transition-colors '+(on?'bg-white text-navy shadow-sm':'text-ink-2 hover:bg-white/60')},[
      el('span',{class:'flex max-w-full items-center gap-1.5'},[el('span',{class:C.navDot+' '+C.bar[s]+' shrink-0'}),el('span',{class:'truncate',text:COL_NAMES[s]})]),
      el('span',{class:'mt-0.5 text-[11px] font-medium '+(on?'text-navy':'text-muted'),text:String(n)})]);
    b.onclick=function(){board.tab=s;renderBoard();window.scrollTo({top:0,behavior:'smooth'})};
    box.appendChild(b)});
}
function renderBoard(){
  var wrap=$('board');wrap.textContent='';renderBoardTabs();
  STATUSES.forEach(function(s){
    var rows=(board.cols[s]||[]).filter(boardMatch),list=el('div',{class:'flex min-h-32 flex-1 flex-col gap-2 p-2 pt-0 max-lg:pt-2'});
    rows.forEach(function(r){list.appendChild(boardCard(r))});
    if(!rows.length)list.appendChild(el('p',{class:'rounded-xl border border-dashed border-[#c9cfe0] px-3 py-6 text-center text-xs text-muted',text:board.q?'No matches':'No requests'}));
    var shown=(board.cols[s]||[]).length,total=board.totals[s]||0;
    var more=total>shown?el('button',{type:'button',class:'mx-2 mb-2 rounded-lg px-2 py-2 text-xs font-semibold text-royal hover:bg-white',text:'Showing newest '+shown+' of '+total+'. See all'}):null;
    if(more)more.onclick=function(){go('requests',s)};
    wrap.appendChild(el('section',{class:C.bCol+(board.tab===s?'':' max-lg:hidden'),'data-col':s,'aria-label':COL_NAMES[s]+' column, '+total+' requests'},[
      el('header',{class:'flex items-center gap-2 px-3 pt-3 pb-2 max-lg:hidden'},[el('span',{class:C.navDot+' '+C.bar[s]}),el('h2',{class:'text-[13px] font-semibold tracking-wide uppercase',text:COL_NAMES[s]}),el('span',{class:'ml-auto rounded-full bg-white px-2 text-xs font-semibold text-muted',text:String(total)})]),
      list,more]));
  });
}
$('board-q').oninput=function(){board.q=$('board-q').value.trim().toLowerCase();renderBoard()};

// Pointer dragging: mouse drags after a small move; touch needs a short press-and-hold so scrolling still works.
function blockTouch(e){if(drag&&drag.active)e.preventDefault()}
document.addEventListener('touchmove',blockTouch,{passive:false});
function dragStart(e,card,r){
  if(e.button>0||e.target.closest('select,button'))return;
  // Below desktop the tabs show one column, so there is nowhere to drag to.
  if(!matchMedia('(min-width:1024px)').matches)return;
  drag={card:card,r:r,x:e.clientX,y:e.clientY,id:e.pointerId,active:false,touch:e.pointerType!=='mouse',over:null};
  if(drag.touch)drag.timer=setTimeout(function(){if(drag&&!drag.active)dragBegin()},350);
  document.addEventListener('pointermove',dragMove);document.addEventListener('pointerup',dragEnd);document.addEventListener('pointercancel',dragCancel);document.addEventListener('keydown',dragKey);
}
function dragBegin(){
  var c=drag.card,box=c.getBoundingClientRect();drag.active=true;drag.dx=drag.x-box.left;drag.dy=drag.y-box.top;
  var g=c.cloneNode(true);g.className=C.bGhost;g.removeAttribute('tabindex');g.setAttribute('aria-hidden','true');g.style.width=box.width+'px';
  document.body.appendChild(g);drag.ghost=g;c.style.opacity='0.35';dragPlace(drag.x,drag.y);
  if(navigator.vibrate&&drag.touch)navigator.vibrate(10);
}
function dragPlace(x,y){
  drag.ghost.style.transform='translate('+(x-drag.dx)+'px,'+(y-drag.dy)+'px) rotate(2deg)';
  var under=document.elementFromPoint(x,y),col=under&&under.closest('[data-col]');
  if(drag.over&&drag.over!==col)drag.over.className=C.bCol;
  if(col&&col!==drag.over)col.className=C.bCol+' '+C.bColOver;
  drag.over=col||null;
  var b=$('board');if(b.scrollWidth>b.clientWidth){if(x<48)b.scrollLeft-=14;else if(x>innerWidth-48)b.scrollLeft+=14}
}
function dragMove(e){
  if(!drag||e.pointerId!==drag.id)return;
  if(!drag.active){var far=Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>6;
    if(drag.touch){if(far)dragCancel();return}
    if(!far)return;dragBegin()}
  e.preventDefault();dragPlace(e.clientX,e.clientY);
}
function dragCleanup(){
  if(!drag)return;clearTimeout(drag.timer);
  document.removeEventListener('pointermove',dragMove);document.removeEventListener('pointerup',dragEnd);document.removeEventListener('pointercancel',dragCancel);document.removeEventListener('keydown',dragKey);
  if(drag.ghost)drag.ghost.remove();drag.card.style.opacity='';if(drag.over)drag.over.className=C.bCol;
  var d=drag;drag=null;return d;
}
function dragCancel(){dragCleanup()}
function dragKey(e){if(e.key==='Escape'&&drag&&drag.active){var d=dragCleanup();d.card._dragged=true;$('board-live').textContent='Move cancelled.'}}
function dragEnd(e){
  if(!drag||e.pointerId!==drag.id)return;
  var was=drag.active,d=dragCleanup();if(!was)return;
  d.card._dragged=true;setTimeout(function(){d.card._dragged=false},0);
  var to=d.over&&d.over.getAttribute('data-col');if(to&&to!==d.r.status)moveCard(d.r,to);
}
function moveCard(r,to){
  var from=r.status,ask=statusAsk(r,to);
  (ask?confirmBox(ask):Promise.resolve(true)).then(function(yes){
    if(!yes)return;
    // Move it straight away; put it back if the server says no.
    var shift=function(a,b){board.cols[a]=board.cols[a].filter(function(x){return x!==r});board.cols[b]=[r].concat(board.cols[b]||[]);board.totals[a]--;board.totals[b]++;r.status=b;renderBoard()};
    shift(from,to);$('board-live').textContent=r.full_name+' moved to '+COL_NAMES[to]+'.';
    api('/api/admin/requests/'+r.id,'PATCH',{status:to}).then(function(b){
      if(b.status===401)return start();
      if(!b.row){shift(to,from);toast(b.error||'Could not move '+r.full_name,true);$('board-live').textContent='Move failed. '+r.full_name+' is back in '+COL_NAMES[from]+'.';return}
      Object.assign(r,b.row);renderBoard();loadStats();
      toast(r.full_name+' moved to '+COL_NAMES[to]+emailNote(b.emailed,'confirmation',r.email)+emailNote(b.reviewed,'review request',r.email),b.emailed==='failed'||b.reviewed==='failed');
      var c=document.querySelector('#board [data-id="'+r.id+'"]');if(c)c.focus();
    });
  });
}

// ---- technicians (Settings) ----
var techEdit=[];
function renderTechSettings(){
  var edit=can('schedule.manage');$('tech-readonly').hidden=edit;
  var box=$('tech-list');box.textContent='';
  if(!techEdit.length)box.appendChild(el('p',{class:'text-[13px] text-muted',text:'No technicians. Add the first one below.'}));
  techEdit.forEach(function(t,i){
    var name=el('input',{class:C.input,type:'text',maxlength:'60',value:t.name,'aria-label':'Technician '+(i+1)+' name'});
    name.oninput=function(){t.name=name.value};
    // How this person signs in: the owner's (superadmin) account, or their own email.
    var email=el('input',{class:C.input,type:'email',maxlength:'254',value:t.owner?'':(t.email||''),placeholder:t.owner?'Owner sign-in':'Sign-in email (optional)','aria-label':'Sign-in email for '+(t.name||'technician '+(i+1))});
    if(t.owner)email.setAttribute('data-locked','true');email.oninput=function(){t.email=email.value.trim()};
    var own=el('input',{type:'checkbox',class:C.check});own.checked=!!t.owner;
    own.onchange=function(){techEdit.forEach(function(x){x.owner=false});t.owner=own.checked;if(t.owner)t.email='';renderTechSettings()};
    var del=el('button',{type:'button',class:C.schedIconBtn,'aria-label':'Remove '+t.name,html:ICON.close});
    del.onclick=function(){techEdit.splice(i,1);renderTechSettings()};
    box.appendChild(el('div',{class:'grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-line p-3 xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto_auto]'},[
      el('span',{class:'grid size-10 shrink-0 place-items-center rounded-full bg-navy text-xs font-bold text-white','aria-hidden':'true',text:initials(t.name)}),
      el('span',{class:'min-w-0'},[name]),
      el('span',{class:'col-span-3 min-w-0 xl:col-span-1'},[email]),
      el('label',{class:C.permLabel+' col-span-3 xl:col-span-1'},[own,'Owner']),
      el('span',{class:'col-start-3 row-start-1 xl:col-start-auto xl:row-start-auto'},[del])]));
  });
  $$('input,button',$('tech-card')).forEach(function(n){n.disabled=!edit||n.getAttribute('data-locked')==='true'});
}
function loadTechSettings(){$('tech-error').textContent='';loadTechs().then(function(list){if(!list){$('tech-error').textContent='Could not load the technicians.';return}techEdit=list.filter(function(t){return t.active}).map(function(t){return {id:t.id,name:t.name,email:t.email||'',owner:!!t.owner}});renderTechSettings()})}
$('tech-add-form').onsubmit=function(e){e.preventDefault();var v=$('tech-new').value.trim();if(!v)return $('tech-new').focus();techEdit.push({name:v});$('tech-new').value='';renderTechSettings();$('tech-new').focus()};
$('tech-save').onclick=function(){var b=$('tech-save');busy(b,true);$('tech-error').textContent='';
  api('/api/admin/technicians','PUT',{technicians:techEdit}).then(function(res){busy(b,false);
    if(res.status===401)return start();
    if(!res.technicians){$('tech-error').textContent=(res.errors||[res.error||'Could not save.']).join(' ');return}
    techCache=res.technicians;loadTechSettings();toast('Technicians saved')})};

// ---- price book (Settings) ----
var prices={rows:[],services:[],parts:[]};
function renderPrices(){
  var edit=can('schedule.manage');$('price-readonly').hidden=edit;
  var box=$('price-rows');box.textContent='';
  if(!prices.rows.length)box.appendChild(el('p',{class:'rounded-lg bg-canvas px-4 py-6 text-center text-sm text-muted',text:'No prices yet. Customers won’t see estimates until you add some. Start with your most common job, like a windshield replacement.'}));
  prices.rows.forEach(function(row,i){
    var n=i+1;
    var svc=el('select',{class:C.select+' min-h-10','aria-label':'Line '+n+' service'},prices.services.map(function(x){return el('option',{value:x.id,text:x.name})}));svc.value=row.serviceId;svc.onchange=function(){row.serviceId=svc.value};
    var part=el('select',{class:C.select+' min-h-10','aria-label':'Line '+n+' glass part'},[el('option',{value:'',text:'Any glass'})].concat(prices.parts.map(function(x){return el('option',{value:x.id,text:x.label})})));part.value=row.part;part.onchange=function(){row.part=part.value};
    var make=el('input',{class:C.input+' min-h-10',type:'text',maxlength:'40',value:row.make,placeholder:'Any make','aria-label':'Line '+n+' make'});make.oninput=function(){row.make=make.value};
    var lab=el('input',{class:C.input+' min-h-10',type:'text',maxlength:'80',value:row.label,placeholder:'e.g. Windshield, OEM-equivalent','aria-label':'Line '+n+' description'});lab.oninput=function(){row.label=lab.value};
    var low=el('input',{class:C.input+' min-h-10 text-right tabular-nums',type:'text',inputmode:'decimal',value:row.low,placeholder:'0','aria-label':'Line '+n+' low price'});low.oninput=function(){row.low=low.value};
    var high=el('input',{class:C.input+' min-h-10 text-right tabular-nums',type:'text',inputmode:'decimal',value:row.high,placeholder:'same','aria-label':'Line '+n+' high price'});high.oninput=function(){row.high=high.value};
    var remove=function(){prices.rows.splice(i,1);renderPrices()};
    var del=el('button',{type:'button',class:C.schedIconBtn+' size-10 hidden 2xl:grid','aria-label':'Remove line '+n,html:ICON.close});del.onclick=remove;
    var del2=el('button',{type:'button',class:C.secondary+' '+C.small+' 2xl:hidden','aria-label':'Remove line '+n,text:'Remove'});del2.onclick=remove;
    var wrap=function(x){return el('span',{class:C.selectWrap},[x,el('span',{class:C.selectIcon,html:ICON.chev})])};
    // Below desktop each field has its own caption (the column headings only show on desktop).
    var field=function(cap,x,extra){return el('label',{class:'block min-w-0'+(extra?' '+extra:'')},[el('span',{class:'mb-1 block text-xs font-semibold text-muted 2xl:sr-only',text:cap}),x])};
    box.appendChild(el('div',{class:'rounded-xl border border-line p-3 2xl:grid 2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_6rem_6rem_2.75rem] 2xl:items-center 2xl:gap-2 2xl:rounded-none 2xl:border-0 2xl:p-0'},[
      el('div',{class:'mb-2.5 flex items-center justify-between gap-2 2xl:hidden'},[el('span',{class:'text-sm font-semibold text-ink',text:'Price line '+n}),del2]),
      el('div',{class:'grid grid-cols-2 gap-x-2 gap-y-2.5 sm:grid-cols-3 2xl:contents'},[
        field('Service',wrap(svc),'col-span-2 sm:col-span-1'),field('Glass part',wrap(part)),field('Make',make),
        field('Description',lab,'col-span-2 sm:col-span-3 2xl:col-span-1'),field('Low $',low),field('High $',high)]),
      del]));
  });
  $$('input,select,button',$('price-card')).forEach(function(x){x.disabled=!edit});
}
function loadPrices(){
  $('price-error').textContent='';
  api('/api/admin/price-book').then(function(b){
    if(b.status===401)return start();
    if(!b.book){$('price-error').textContent=b.error||'Could not load the price book.';return}
    prices.services=b.services;prices.parts=b.parts;
    var d=function(c){return c==null?'':(c/100).toFixed(2).replace(/[.]00$/,'')};
    $('price-tax').value=b.book.taxRate||'';$('price-fee').value=d(b.book.mobileFee)==='0'?'':d(b.book.mobileFee);
    prices.rows=b.book.rows.map(function(x){return {serviceId:x.serviceId,part:x.part||'',make:x.make||'',label:x.label,low:d(x.low),high:x.high===x.low?'':d(x.high)}});
    renderPrices();
  });
}
$('price-add').onclick=function(){var last=prices.rows[prices.rows.length-1];prices.rows.push({serviceId:last?last.serviceId:(prices.services[0]||{}).id,part:'',make:'',label:'',low:'',high:''});renderPrices();var ins=$$('#price-rows input[aria-label$="description"]');ins[ins.length-1].focus()};
$('price-save').onclick=function(){var b=$('price-save');busy(b,true);$('price-error').textContent='';
  api('/api/admin/price-book','PUT',{book:{taxRate:$('price-tax').value||0,mobileFee:$('price-fee').value||0,rows:prices.rows}}).then(function(res){busy(b,false);
    if(res.status===401)return start();
    if(!res.book){$('price-error').textContent=(res.errors||[res.error||'Could not save.']).join(' ');return}
    loadPrices();toast('Prices saved. Estimates on the website use them now.')})};

// ---- calendar ----
var cal={month:'',selected:'',rows:[]};
function dayStr(d){return d.toISOString().slice(0,10)}
function dayOf(s){return new Date(s+'T12:00:00Z')}
function addDay(s,n){var d=dayOf(s);d.setUTCDate(d.getUTCDate()+n);return dayStr(d)}
function todayCentral(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
function dayLabel(s,o){return new Intl.DateTimeFormat('en-US',Object.assign({timeZone:'UTC'},o||{weekday:'long',month:'long',day:'numeric'})).format(dayOf(s))}
function startOf(id){return id&&id.length===9?clock(Number(id.slice(0,2))*60+Number(id.slice(2,4))):''}
function openDay(d,sc){return !!sc&&sc.days.indexOf(dayOf(d).getUTCDay())>=0&&sc.closedDates.indexOf(d)<0}
function confirmed(r){return r.status==='booked'}
function loadCalendar(){
  $('cal-remind').hidden=!can('requests.edit');
  var today=todayCentral();
  if(!cal.month){cal.month=today.slice(0,7);cal.selected=today}
  var first=cal.month+'-01',start=addDay(first,-dayOf(first).getUTCDay()),days=[];
  for(var d=start;days.length<42;d=addDay(d,1)){if(days.length>=35&&d.slice(0,7)!==cal.month)break;days.push(d)}
  $('cal-title').textContent=dayLabel(first,{month:'long',year:'numeric'});
  $('cal-error').textContent='';
  var grid=$('cal-grid');grid.setAttribute('aria-busy','true');
  api('/api/admin/appointments?from='+days[0]+'&to='+days[days.length-1]).then(function(b){
    grid.removeAttribute('aria-busy');
    if(b.status===401)return start();
    if(!b.rows){$('cal-error').textContent=b.error||'Could not load appointments.';b.rows=[]}
    cal.rows=b.rows;cal.schedule=b.schedule||null;
    grid.textContent='';
    days.forEach(function(d){
      var items=cal.rows.filter(function(r){return r.preferred_date===d});
      var out=d.slice(0,7)!==cal.month,closed=cal.schedule&&!openDay(d,cal.schedule);
      var cell=el('button',{type:'button',class:C.calDay+(out?' '+C.calDayOut:closed?' '+C.calClosed:''),'aria-pressed':String(d===cal.selected),'aria-label':dayLabel(d)+', '+(items.length?items.length+' appointment'+(items.length===1?'':'s'):'no appointments')+(closed?', closed for bookings':'')},[
        el('span',{class:'flex items-center justify-between gap-1'},[el('span',{class:C.calNum+(d===today?' '+C.calToday:''),text:String(Number(d.slice(8)))}),items.length?el('span',{class:'flex gap-0.5'},items.map(function(r){return el('span',{class:C.calDot+' '+(confirmed(r)?'bg-[#16a058]':'bg-[#f5c451]')})})):null])
      ].concat(items.slice(0,3).map(function(r){return el('span',{class:C.calChip+' '+(confirmed(r)?C.calChipOk:C.calChipReq),text:startOf(r.preferred_window)+' '+r.full_name})}),items.length>3?[el('span',{class:'hidden px-1.5 text-xs font-medium text-muted sm:block',text:'+'+(items.length-3)+' more'})]:[]));
      cell.onclick=function(){cal.selected=d;$$('[aria-pressed]',grid).forEach(function(n){n.setAttribute('aria-pressed','false')});cell.setAttribute('aria-pressed','true');renderAgenda()};
      grid.appendChild(cell);
    });
    renderAgenda();
  });
}
function renderAgenda(){
  var d=cal.selected,items=cal.rows.filter(function(r){return r.preferred_date===d});
  $('agenda-title').textContent=dayLabel(d);
  var total=cal.schedule&&openDay(d,cal.schedule)?cal.schedule.windows.length:0;
  $('agenda-sub').textContent=!total?(items.length?items.length+' held · closed for new bookings':'Closed for bookings.'):items.length?items.length+' of '+total+' window'+(total===1?'':'s')+' held':(total===1?'The window is free.':'All '+total+' windows are free.');
  var box=$('agenda');box.textContent='';
  if(!items.length){box.appendChild(emptyState('Nothing booked','Requests that choose this day appear here.'));return}
  items.forEach(function(r){var b=el('button',{class:C.agendaItem},[
    el('span',{class:'w-24 shrink-0'},[el('span',{class:'block truncate text-sm font-semibold',text:r.window_name||''}),el('span',{class:'block text-xs text-muted',text:r.window_time||''})]),
    el('span',{class:'min-w-0 flex-1'},[el('span',{class:C.main,text:r.full_name}),el('span',{class:C.sub,text:r.service_name+' · '+r.location}),el('span',{class:'mt-0.5 block truncate text-xs font-semibold '+(r.technician_names.length?'text-navy':'text-[#8a5300]'),text:r.technician_names.length?r.technician_names.join(', '):'No technician yet'})]),
    pill(confirmed(r)?'booked':'contacted',confirmed(r)?'Confirmed':'Requested')]);
    b.onclick=function(){openRequest(r)};box.appendChild(b)});
}
$('cal-prev').onclick=function(){var d=dayOf(cal.month+'-01');d.setUTCMonth(d.getUTCMonth()-1);cal.month=dayStr(d).slice(0,7);cal.selected=cal.month+'-01';loadCalendar()};
$('cal-next').onclick=function(){var d=dayOf(cal.month+'-01');d.setUTCMonth(d.getUTCMonth()+1);cal.month=dayStr(d).slice(0,7);cal.selected=cal.month+'-01';loadCalendar()};
$('cal-today').onclick=function(){cal.month='';loadCalendar()};
$('cal-schedule').onclick=function(){go('settings')};
$('cal-remind').onclick=function(){var b=$('cal-remind');confirmBox({title:'Send tomorrow’s reminders now?',text:'Customers with a confirmed appointment tomorrow get a reminder, and quotes nobody has booked after 3 days get one follow-up. Finished, missed and expired requests move to Done. No one gets the same email twice. The live site also does this every morning.',ok:'Run now'}).then(function(yes){if(!yes)return;busy(b,true);
  api('/api/admin/reminders','POST',{}).then(function(res){busy(b,false);if(res.status===401)return start();
    if(res.status!==200)return toast(res.error||'Could not send reminders',true);
    var f=res.followUps||{},parts=[];
    parts.push(res.sent?res.sent+' appointment reminder'+(res.sent===1?'':'s'):'no appointment reminders');
    parts.push(f.sent?f.sent+' quote follow-up'+(f.sent===1?'':'s'):'no quote follow-ups');
    var st=res.statuses||{},moved=(st.done||0)+(st.missed||0)+(st.expired||0);
    toast('Sent '+parts.join(' and ')+((res.failed||f.failed)?'. '+((res.failed||0)+(f.failed||0))+' could not be sent':'')+(moved?'. Moved '+moved+' finished or expired request'+(moved===1?'':'s')+' to Done':''),(res.failed||f.failed)>0);if(moved){loadStats();loadCalendar()}})})};

// ---- booking schedule (Settings) ----
var sched=null,schedDefaults=null;
var DAY_SHORT=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],DAY_LONG=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function mins(t){return Number(t.slice(0,2))*60+Number(t.slice(3,5))}
function clock(m,period){var h=Math.floor(m/60)%24,mm=m%60,t=String(h%12||12)+(mm?':'+String(mm).padStart(2,'0'):'');return period===false?t:t+' '+(h<12?'AM':'PM')}
function timeOptions(current){var list=[];for(var m=5*60;m<=22*60;m+=15)list.push(m);var c=current?mins(current):null;if(c!=null&&list.indexOf(c)<0){list.push(c);list.sort(function(a,b){return a-b})}
  return list.map(function(m){var v=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');return el('option',{value:v,text:clock(m)})})}
function schedPreview(){
  if(!sched)return;var d=sched.days,ws=sched.windows.filter(function(w){return w.start&&w.end});
  var run=d.length>2&&d.every(function(x,i){return i===0||x===d[i-1]+1});
  var days=d.length===7?'Every day':!d.length?'No days':run?DAY_SHORT[d[0]]+'–'+DAY_SHORT[d[d.length-1]]:d.map(function(x){return DAY_SHORT[x]}).join(', ');
  var hours=ws.length?', '+clock(Math.min.apply(null,ws.map(function(w){return mins(w.start)})))+' to '+clock(Math.max.apply(null,ws.map(function(w){return mins(w.end)}))):'';
  $('sched-preview').textContent='Customers see: '+days+hours+' · '+sched.windows.length+' window'+(sched.windows.length===1?'':'s')}
function renderSchedule(){
  var edit=can('schedule.manage');$('sched-readonly').hidden=edit;
  var box=$('sched-windows');box.textContent='';
  sched.windows.forEach(function(w,i){
    var name=el('input',{class:C.input,type:'text',maxlength:'24',value:w.name,'aria-label':'Window '+(i+1)+' name',placeholder:'Morning'});
    name.oninput=function(){w.name=name.value;del.setAttribute('aria-label','Remove '+(w.name||'window '+(i+1)));schedPreview()};
    var pick=function(key,label){var s=el('select',{class:C.select,'aria-label':'Window '+(i+1)+' '+label},timeOptions(w[key]));s.value=w[key];s.onchange=function(){w[key]=s.value;schedPreview()};
      return el('label',{class:'min-w-0'},[el('span',{class:C.label+' sm:hidden',text:cap(label)}),el('span',{class:C.selectWrap},[s,el('span',{class:C.selectIcon,html:ICON.chev})])])};
    var del=el('button',{type:'button',class:C.schedIconBtn,'aria-label':'Remove '+(w.name||'window '+(i+1)),html:ICON.close});
    del.disabled=!edit||sched.windows.length<2;
    del.onclick=function(){sched.windows.splice(i,1);renderSchedule()};
    box.appendChild(el('div',{class:C.schedRow},[
      el('label',{class:'col-span-3 min-w-0 sm:col-span-1'},[el('span',{class:C.label+(i?' sm:sr-only':''),text:'Name'}),name]),
      (function(){var n=pick('start','starts');if(i===0)n.firstChild.className=C.label;return n})(),
      (function(){var n=pick('end','ends');if(i===0)n.firstChild.className=C.label;return n})(),
      del]));
  });
  $('sched-add').disabled=!edit||sched.windows.length>=8;
  var days=$('sched-days');days.textContent='';
  [1,2,3,4,5,6,0].forEach(function(d){
    var cb=el('input',{type:'checkbox',class:'sr-only'});cb.checked=sched.days.indexOf(d)>=0;
    cb.onchange=function(){sched.days=cb.checked?sched.days.concat(d):sched.days.filter(function(x){return x!==d});sched.days.sort(function(a,b){return a-b});schedPreview()};
    days.appendChild(el('label',{class:C.schedDay,title:DAY_LONG[d]},[cb,el('span',{text:DAY_SHORT[d]}),el('span',{class:'sr-only',text:' ('+DAY_LONG[d]+')'})]));
  });
  $('sched-ahead').value=sched.daysAhead;$('sched-lead').value=sched.leadHours;
  var list=$('sched-closed-list');list.textContent='';
  if(!sched.closedDates.length)list.appendChild(el('p',{class:'text-[13px] text-muted',text:'No closed dates.'}));
  sched.closedDates.forEach(function(d){
    var x=el('button',{type:'button',class:C.schedChipX,'aria-label':'Remove '+dayLabel(d,{weekday:'short',month:'short',day:'numeric',year:'numeric'}),html:ICON.close});
    x.disabled=!edit;x.onclick=function(){sched.closedDates=sched.closedDates.filter(function(y){return y!==d});renderSchedule()};
    list.appendChild(el('span',{class:C.schedChip},[dayLabel(d,{weekday:'short',month:'short',day:'numeric',year:'numeric'}),x]));
  });
  $$('input,select,button',$('schedule-card')).forEach(function(n){if(!edit)n.disabled=true});
  schedPreview();
}
function loadScheduleSettings(){
  $('sched-error').textContent='';
  api('/api/admin/schedule').then(function(b){
    if(b.status===401)return start();
    if(!b.schedule){$('sched-error').textContent=b.error||'Could not load the booking schedule.';return}
    sched=JSON.parse(JSON.stringify(b.schedule));schedDefaults=b.defaults;renderSchedule();
  });
}
$('sched-add').onclick=function(){
  var last=sched.windows[sched.windows.length-1],s=last?Math.min(mins(last.end),21*60):8*60,e=Math.min(s+120,22*60);
  var hhmm=function(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
  sched.windows.push({name:'',start:hhmm(s),end:hhmm(e)});renderSchedule();
  var inputs=$$('#sched-windows input[type=text]');inputs[inputs.length-1].focus();
};
$('sched-ahead').oninput=function(){sched.daysAhead=Number($('sched-ahead').value)};
$('sched-lead').oninput=function(){sched.leadHours=Number($('sched-lead').value)};
$('sched-closed-add').onclick=function(){
  var d=$('sched-closed-date').value;if(!d)return $('sched-closed-date').focus();
  if(sched.closedDates.indexOf(d)<0){sched.closedDates.push(d);sched.closedDates.sort()}
  $('sched-closed-date').value='';renderSchedule();$('sched-closed-date').focus();
};
$('sched-reset').onclick=function(){
  confirmBox({title:'Use the default schedule?',text:'Mon–Fri with Morning, Midday and Afternoon windows, 60 days ahead and 2 hours notice. Your closed dates are kept. Nothing changes on the website until you save.',ok:'Use defaults'}).then(function(ok){
    if(!ok)return;var keep=sched.closedDates;sched=JSON.parse(JSON.stringify(schedDefaults));sched.closedDates=keep;renderSchedule()});
};
$('sched-save').onclick=function(){
  var b=$('sched-save');b.disabled=true;$('sched-error').textContent='';
  api('/api/admin/schedule','PUT',{schedule:sched}).then(function(r){
    b.disabled=false;
    if(r.status===401)return start();
    if(r.status!==200){$('sched-error').textContent=(r.errors||[r.error||'Could not save.']).join(' ');return}
    sched=r.schedule;renderSchedule();
    toast('Schedule saved. The website calendar uses it now.'+(r.rebuild==='started'?' Opening hours on the website update in a few minutes.':r.rebuild==='off'?' Opening hours on the website update on the next deploy.':r.rebuild==='failed'?' The website rebuild could not be started, so opening hours update on the next deploy.':''),r.rebuild==='failed');
  });
};

start();
})();`
  .replace('__C__', JSON.stringify(C))
  .replace('__ICON__', JSON.stringify(ICON));

export function adminPage() {
  const nonce = randomBytes(16).toString('base64');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#010b3d">
<title>Admin | Total Mobile Install</title>
<link rel="icon" href="/images/brand/favicon.png">
<link rel="preload" href="/fonts/admin/inter-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/admin/poppins-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<style nonce="${nonce}">${styles}</style>
</head>
<body>${body}
<script nonce="${nonce}">${script}</script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      ...securityHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}
