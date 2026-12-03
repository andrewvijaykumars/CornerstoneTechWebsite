# Cornerstone Tech Advisory LLP: Website

Animated, installable (PWA) marketing site for Cornerstone Tech Advisory LLP, hosted on Cloudflare Pages at https://cornerstonetech.co.in.

Visitors reach the firm by email at a single address, letsconnect@cornerstonetech.co.in (hosted on Zoho Mail). The contact page stays form-free.

The site also publishes **Insights** (open articles) and **gated whitepapers**. Whitepapers and newsletter sign-ups collect confirmed (double opt-in) email addresses. A first-party, cookie-free beacon scores how engaged each lead is, and a private dashboard at `/admin/` shows visitors and leads. Setup and operations: **[docs/LEADS.md](docs/LEADS.md)**.

## Stack

| Layer | Choice |
|---|---|
| Framework | Astro (static output) + TypeScript |
| Animation | GSAP (ScrollTrigger, SplitText), Lenis smooth scroll, a dependency-free raw WebGL hero globe (about 4 KB gzipped), CSS cross-document view transitions |
| Styling | Hand-written CSS with design tokens (`src/styles`), self-hosted Inter and Space Grotesk |
| PWA | `public/manifest.webmanifest`, `public/sw.js` (stamped with a build version and precache list by `scripts/stamp-sw.mjs`), `public/offline.html` |
| Content | Astro content collections (`src/content/blog`, `src/content/whitepapers`) edited in Sveltia CMS at `/cms/` (GitHub sign-in) |
| Server | Cloudflare Pages Functions (`functions/api/*`, shared code in `server/`), D1 database, private R2 bucket for PDFs, Turnstile, Resend for email, Cloudflare Access for `/admin/` |
| Analytics | Cloudflare Web Analytics (cookie-free) plus the site's own first-party beacon (`/api/track`) for reading insight and lead scoring |
| Security | `public/_headers`: strict CSP (no inline scripts or styles; only Turnstile and Web Analytics as third parties), HSTS, frame, referrer and permissions policies; Functions set their own headers; `public/.well-known/security.txt` |

## Commands

```
npm install
npm run dev              # Astro dev server (drafts visible)
npm run build            # builds dist/ and stamps the service worker (PUBLIC_SHOW_DRAFTS=1 includes drafts)
node scripts/serve.mjs   # serves dist/ with the production headers on :4321 (static only)
npm run pages:dev        # build, then site + Functions + local D1/R2 on :8788 (copy .dev.vars.example to .dev.vars first)
npm test                 # Playwright smoke and insights tests (uses installed Microsoft Edge)
npm run test:unit        # server unit tests (tokens, scoring, validation)
npm run test:api         # end-to-end lead pipeline against pages:dev
node tests/audit.mjs     # link, heading, overflow and tap-target audit (server must be running)
npm run check            # astro check + type check of the Functions
npm run icons            # regenerate PNG icons and the social card from public/icons/icon.svg
npm run db:migrate       # apply D1 migrations to the production database
npm run deploy           # build and upload to Cloudflare Pages (run `npx wrangler login` first); CI deploys on push to main
```

## Pages

Home, Services (+12 detail pages), Industries (+12 detail pages), Insights (articles, topic pages, RSS at `/rss.xml`), Whitepapers (gated landing pages), About, Contact, Privacy, Terms, 404, plus the private `/admin/` dashboard and the `/cms/` editor. Content lives in `src/data` (`services.ts`, `industries.ts`, `site.ts`) and `src/content` (articles and whitepapers). Business details are shown only when filled in `site.details` in `src/data/site.ts` (LLPIN, address, phone, LinkedIn).

## Experience

- Preloader (home, once per session), 3D particle globe, split-text headline reveal, rotating capability word, technology marquee, scroll-scrubbed manifesto, pinned horizontal services showcase (desktop) and swipeable carousel (phones), counters, industries explorer, self-drawing process timeline, FAQ, custom cursor, magnetic buttons, 3D card tilt, scroll progress bar.
- Reduced motion removes all animation. Save-Data, software-rendered WebGL and no-WebGL browsers get a static gradient instead of the globe (append `?globe=force` to test the globe on a software renderer).
- Devices: 320 px phones to 4K. The root font size scales at 1920, 2560 and 3200 px for Smart TVs. Everything is keyboard and D-pad reachable with strong focus rings.

## Hosting and security

- Cloudflare Pages project `cornerstonetech`, deployed by GitHub Actions on push to `main` (`.github/workflows/deploy.yml`, enabled by the `CF_DEPLOY` variable) or manually with `npm run deploy`. Custom domains: `cornerstonetech.co.in` and `www` (301 to the apex).
- D1 `cornerstone-leads` and R2 `cornerstone-whitepapers` are bound in `wrangler.toml`; secrets are Pages secrets only. `/admin/` and `/api/admin/` are protected by Cloudflare Access and verified again in the Functions.
- Cloudflare zone: SSL Full (strict), Always Use HTTPS, TLS 1.2 minimum, HTTPS rewrites, DNSSEC enabled (add the DS record at the registrar to activate it), email obfuscation off (mailto links are plain).
- DNS: only the website CNAMEs plus Zoho Mail (MX, SPF, DKIM), one DMARC record, and the Resend sending records on the `mail.` subdomain. Do not enable Cloudflare Email Routing: it would replace the Zoho MX records.
- GitHub: public repo with secret scanning and push protection, Dependabot alerts and updates, CodeQL, CI (`npm audit`, type check, build), branch protection on `main` (no force pushes or deletion). Actions are pinned to commit SHAs.
- `*.pages.dev` addresses are marked noindex; the canonical site is cornerstonetech.co.in.

## Verification checklist

- `npm run build`, `npm run check`, `npm test` and `node tests/audit.mjs` pass.
- Cross-device sweep (`npm run test:devices` against `wrangler pages dev --local-protocol https`) reports no issues on phones, tablets, laptops and TVs across Edge, WebKit and Firefox.
- securityheaders.com and Mozilla Observatory on the live URL.
- Lighthouse on the live URL (mobile).
- Install as an app on Android Chrome, iOS Safari (Add to Home Screen) and desktop Edge/Chrome.
- Smoke test on a Smart TV browser (Samsung or LG).

## Phase 2 ideas

Case studies, careers page, multi-language (Hindi and Tamil), real client logos and testimonials once available, CRM sync (Zoho CRM or HubSpot) for leads, and scheduled newsletter sending from the dashboard. (Done: insights blog, gated whitepapers, lead capture and scoring; see docs/LEADS.md.)
