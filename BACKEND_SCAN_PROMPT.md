# Prompt: Scan the Project and Plan a Free, Simple Backend

Copy everything below the line into your AI coding agent (Claude Code, Codex, Gemini) at the repo root.

---

You are a senior full-stack engineer. Scan this repository and tell me exactly what it is today, then plan a backend extension that deploys for **$0** with the **least setup possible**. Do not write backend code yet. Produce a report first and wait for my approval.

## Context I already know (verify, don't trust)

- Stack: Vite 7 + React 19 + react-router-dom 7, pre-rendered to static HTML (`scripts/build.mjs`, `.ssr-build/`), output in `dist/`.
- Hosting: Netlify (`netlify.toml`, `NETLIFY_DEPLOY.md`), Node 22.
- It is **probably not pure frontend**: there is already one serverless function, `netlify/functions/contact.mjs`, plus `server/` (`contact.mjs`, `requestEmail.mjs`, `requestActions.mjs`, `customerCopy.mjs`) that sends email through Resend and optionally Gmail (nodemailer).
- Env vars are in `.env.example`. `VITE_*` values are public; `RESEND_API_KEY`, `GMAIL_*`, `ALLOWED_ORIGINS` are server-only.
- Docs to read first: `README.md`, `INTEGRATIONS.md`, `EMAIL_SETUP.md`, `NETLIFY_DEPLOY.md`, `PRODUCT.md`.

## Step 1: Classify the project

Answer with evidence (file paths and line numbers):

1. Is it pure frontend, static plus serverless, or does it have a real server? List every place the browser talks to a network endpoint (`fetch`, form `action`, third-party SDKs, map tiles, chatbot).
2. What does `netlify/functions/contact.mjs` do, and how does it share code with `server/`? Is `server/contact.mjs` only a local dev server?
3. What data is collected today (service request form: VIN, plate number, contact info, and so on)? Where does it go? Is anything **stored**, or is it only emailed?
4. Any secrets committed by mistake? Check git-tracked files only (`git ls-files`). Never print secret values. `.env.local` must be in `.gitignore`.
5. Anything in `dist/`, `.ssr-build/` or `node_modules/` that is tracked in git and shouldn't be?

## Step 2: Figure out what the backend needs to do

Using `PRODUCT.md` and the current forms, propose the smallest useful backend. Likely candidates:

- Store service requests in a database instead of only emailing them
- A simple admin view to list and update request status
- Spam protection (honeypot, rate limit, Cloudflare Turnstile, which is free)
- Keep the existing email notifications working

Mark each one as **must have** or **later**. Don't invent features the business didn't ask for.

## Step 3: Recommend the free, easiest deployment

Hard constraints:

- **$0/month** on free tiers, with **no credit card required** where possible
- No always-on server to babysit. Prefer serverless that ships from the same repo.
- Must not break the static pre-rendered pages, SEO, canonical URLs, redirects or security headers already set in `netlify.toml`
- One repo, one deploy command if possible

Default recommendation to check against (change it only with a clear reason):

| Need | Default choice | Why |
|---|---|---|
| API | **Netlify Functions** (already used) | Same repo and deploy, zero new accounts |
| Database | **Supabase free tier** (Postgres plus auth) or **Netlify Blobs** for very simple storage | Free, no server, works from functions |
| Admin login | Supabase Auth, or one password checked in a function | No extra service |
| Email | Keep **Resend free tier** | Already integrated |
| Spam | Honeypot plus Cloudflare Turnstile | Free |

For each choice, state: free-tier limits (requests, storage, cold starts, project pausing after inactivity), what happens when a limit is hit, and the lock-in risk. Mention alternatives briefly (Cloudflare Pages + Workers + D1, Vercel + Neon, Render free) with one line each on why they rank lower **for this repo**.

## Step 4: Output

Write the report to `BACKEND_PLAN.md` with these sections:

1. **Verdict**: pure frontend or not, in one paragraph with evidence
2. **Current architecture**: a short diagram (text or mermaid) of browser → Netlify → function → Resend/Gmail
3. **Risks found**: secrets, CORS, missing validation, missing rate limit, PII handling (VIN, plate, phone)
4. **Proposed backend**: endpoints, data schema, env vars to add
5. **Free deployment plan**: numbered steps a beginner can follow, accounts to create, env vars to set in Netlify (Functions scope)
6. **Free-tier limits and when we'd need to pay**
7. **Implementation checklist** in small, ordered tasks, each testable with `npm run check` or a new script under `scripts/`

Rules:

- Read before you claim. Cite files.
- Don't modify any code, install packages or deploy in this pass.
- Keep existing scripts (`npm run build`, `check`, `check:seo`) passing in the plan.
- Never output secret values from `.env.local`.
- Ask me before choosing between two options that are both reasonable.
