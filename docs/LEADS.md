# Insights, whitepapers and lead capture

This guide explains how the website turns readers into potential customers, how to set it up on Cloudflare, and how to run it day to day.

## Current production status (3 December 2026)

| Part | Status |
|---|---|
| Insights, whitepaper and RSS pages; share buttons; first-party visitor tracking | **Live** |
| D1 database `cornerstone-leads` (migrated); `TOKEN_SECRET` and `IP_SALT` secrets | **Done** |
| Sign-up forms | **Off:** deployed with `PUBLIC_LEAD_CAPTURE=0`, so each form shows a "write to us" email button instead |
| Whitepaper PDF storage (R2) | **Waiting:** enable R2 in the Cloudflare dashboard, run step 1, then uncomment `[[r2_buckets]]` in `wrangler.toml` |
| Confirmation and whitepaper emails (Resend) | **Waiting:** step 3 |
| Turnstile bot protection | **Done:** widget "Cornerstone lead forms" (Managed; cornerstonetech.co.in, www, pages.dev); site key in `site.ts`, `TURNSTILE_SECRET` set |
| `/admin/` dashboard and `/cms/` editor | **Done:** Cloudflare Access app "Cornerstone private" (team `lingering-tree-5eea.cloudflareaccess.com`), GitHub login only, allows `andrewvijaykumars@cornerstonetech.co.in`; the Functions also verify the Access token |
| CMS GitHub sign-in | **Done:** OAuth app "Cornerstone Tech editor"; only `andrewvijaykumars` is allowed (`CMS_ALLOWED_USERS`) |
| Web Analytics, automatic deploys | **Waiting:** steps 4 and 8 |

Once step 3 is done, rebuild **without** `PUBLIC_LEAD_CAPTURE=0`, then `npm run deploy`, to switch the forms on. While Resend is missing, the API refuses sign-ups with a polite message and stores nothing.

**Important:** until then, deploy manually with `PUBLIC_LEAD_CAPTURE=0`:
`$env:PUBLIC_LEAD_CAPTURE='0'; npm run deploy` (PowerShell), or set the repository variable `PUBLIC_LEAD_CAPTURE=0` for automatic deploys.

## Security posture (audited 3 December 2026)

**Private areas** (`/admin`, `/api/admin`, `/cms`, `/api/cms`):
- Cloudflare Access application "Cornerstone private" covers them.
  - Login: GitHub only, opening the sign-in page directly.
  - Who's allowed: only `andrewvijaykumars@cornerstonetech.co.in`.
  - Sessions: 24 hours, using a binding cookie that is HttpOnly and SameSite=Lax.
- The Pages Functions verify the Access token again, so these paths return 401 on `*.pages.dev`.
- The editor additionally requires the GitHub account `andrewvijaykumars` (`CMS_ALLOWED_USERS`). Its OAuth tokens expire.

**Cloudflare zone:**
- SSL Full (strict), TLS 1.2 minimum, TLS 1.3, Always Use HTTPS and Automatic HTTPS Rewrites.
- Edge HSTS: 2 years, including subdomains, preload, nosniff.
- DNSSEC is active.
- CAA allows only `letsencrypt.org` and `pki.goog`, with incident reports to `letsconnect@`.
- Bot Fight Mode and Browser Integrity Check are on.
- Rate limiting rule "API flood protection": 30 requests per 10 s per IP on `/api/`, blocked for 10 s. The Functions have their own per-endpoint limits on top.
- Response headers (`public/_headers` and the Functions): a strict CSP with no inline scripts, frame denial, nosniff, referrer and permissions policies, and COOP/CORP.

**Cloudflare account:** 2FA (authenticator app) is on, you're the only member, and there are no API tokens. Zero Trust is on the Free plan, which has no automatic charges.

**GitHub repository:**
- Only you have access. There are no deploy keys or webhooks.
- Secret protection and push protection are on.
- Dependabot alerts, security updates and malware alerts are on.
- CodeQL is on, with Copilot Autofix, and private vulnerability reporting is enabled.
- `main` can't be force-pushed or deleted, and admins can't bypass that.
- Actions:
  - only your own and GitHub-created actions are allowed, pinned to exact commits
  - default permissions are read-only
  - Actions can't approve pull requests
  - workflows from any outside contributor need approval

**GitHub account:**
- 2FA with an authenticator app; only your own sessions are active.
- The only authorised OAuth apps are your two Cornerstone apps.
- One fine-grained token, `cornerstone_website`, expiring 2 January 2027. There are no classic tokens or SSH keys.

**Recommended manual steps:**
- Add a passkey to GitHub and Cloudflare.
- Remove SMS as a GitHub 2FA fallback.
- Keep recovery codes offline.
- Once DMARC reports look clean, consider moving DMARC from `p=quarantine` to `p=reject`.

## How it works

```
Reader ──> Article (open, shareable, SEO) ──> "Get the whitepaper" ──> Whitepaper page + form
                │                                                         │ Turnstile bot check
                │ first-party beacon (/api/track)                         ▼
                ▼                                                 /api/subscribe ──> "Confirm your email" email
        D1: visitors, events                                              │ (double opt-in)
                                                                          ▼
                                     /api/confirm ──> lead confirmed, anonymous history linked, score computed
                                          │         ──> whitepaper email with a 7-day private link
                                          │         ──> "New lead" alert to letsconnect@
                                          ▼
                                     /api/download ──> PDF streamed from private R2 storage
                                          │
                       later visits keep scoring; at 25+ points a "Hot lead" alert is sent
                                          ▼
                     /admin/ dashboard (Cloudflare Access): leads, timelines, top content, CSV export
```

* **Articles are open.** They rank in search and are easy to share. Every article ends with a newsletter sign-up, and can promote a related whitepaper.
* **Whitepapers are gated.** Readers give their name and work email and confirm it before receiving a private, expiring link. PDFs live in a private R2 bucket and are never published openly.
* **Share buttons** (LinkedIn, X, WhatsApp, email, copy link, and the device share sheet) add `utm_source`, `utm_medium=social` and `utm_campaign=<article>` so the dashboard shows which shares bring visitors.
* **Visitor insight** combines two sources:
  * Cloudflare Web Analytics gives cookie-free totals.
  * A first-party beacon records page views, read depth, share clicks and contact intent against a random ID in `localStorage`.
  * The beacon respects Global Privacy Control, Do Not Track and the switch on the privacy page.
  * Activity is linked to a person only after they confirm their email.

### Lead scoring

Rules live in `server/scoring.ts` and are easy to adjust.

| Signal | Points |
|---|---|
| Article read (60% scrolled and 30 s on the page), each distinct article | +2 (max 20) |
| Whitepaper downloaded, each distinct whitepaper | +10 |
| Return visit (each new browser session after the first) | +3 (max 15) |
| Service or industry detail page viewed, each distinct page | +3 (max 15) |
| Visited Contact, clicked or copied the email address | +8 (once) |
| Subscribed to the newsletter | +5 |
| Business email domain (not Gmail, Yahoo, Outlook and so on) | +5 |
| No activity | −1 per 30 days |

Tiers: **Cold** under 10, **Warm** 10 to 24, **Hot** 25 and above. The first time a lead turns hot, an alert goes to `ALERT_TO`.

## Where things live

| Path | Purpose |
|---|---|
| `src/content/blog/*.md`, `src/content/whitepapers/*.md` | Articles and whitepaper landing pages (edited in the CMS) |
| `src/pages/insights/`, `src/pages/whitepapers/`, `src/pages/rss.xml.ts` | Listing, article, topic, whitepaper and RSS pages |
| `src/components/LeadForm.astro`, `ShareBar.astro`, `PostCard.astro` | Forms, share buttons and cards |
| `src/scripts/track.ts`, `forms.ts`, `admin.ts` | Beacon, form handling and the dashboard |
| `functions/api/*` | Cloudflare Pages Functions: `track`, `subscribe`, `confirm`, `download`, `unsubscribe`, `admin/*`, `cms/*` |
| `server/*` | Shared server code: tokens, validation, scoring, email, Turnstile, Access and rate limits |
| `db/migrations/*.sql`, `db/maintenance.sql` | D1 schema and the daily retention job |
| `public/cms/` | Sveltia CMS (web editor) and its configuration |
| `.github/workflows/deploy.yml`, `maintenance.yml` | Deploy on push to `main`; daily data retention |

## One-time setup

Run the commands from the repository root after `npm install`, and sign in once with `npx wrangler login`.

### 1. Database and file storage

```
npx wrangler d1 create cornerstone-leads          # done: id 585507c7-… is in wrangler.toml
npm run db:migrate                                # done for 0001_init.sql
npx wrangler r2 bucket create cornerstone-whitepapers   # after enabling R2 in the dashboard; then uncomment [[r2_buckets]] in wrangler.toml
```

### 2. Bot protection (Cloudflare Turnstile)

In Cloudflare, go to **Turnstile**, choose **Add widget**, set the hostname to `cornerstonetech.co.in`, and choose **Managed** mode.
* Put the **site key** in `src/data/site.ts` (`integrations.turnstileSiteKey`), or set it as the GitHub repository variable `PUBLIC_TURNSTILE_SITE_KEY`.
* Store the **secret key** as the `TURNSTILE_SECRET` secret (step 5).

The default site key is Cloudflare's always-pass test key; replace it before launch.

### 3. Sending email (Resend)

The Zoho Mail plan only receives mail, so confirmation and whitepaper emails are sent through Resend. The free tier allows 3,000 emails a month.
1. Create a Resend account and add the domain **`mail.cornerstonetech.co.in`**. Using a subdomain leaves the Zoho MX, SPF and DKIM records on the main domain untouched.
2. Add the DNS records that Resend shows (MX and SPF on `send.mail`, and a DKIM TXT record) in Cloudflare DNS, all set to **DNS only**. Wait until Resend shows the domain as verified.
3. Create an API key with **Sending access** only, restricted to that domain, and store it as `RESEND_API_KEY`.

Emails are sent from `insights@mail.cornerstonetech.co.in`. Replies go to `letsconnect@cornerstonetech.co.in` (`EMAIL_REPLY_TO` in `wrangler.toml`).

### 4. Visitor statistics (Cloudflare Web Analytics)

In Cloudflare, go to **Analytics & Logs**, then **Web Analytics**, then **Add a site**, and choose the manual JavaScript snippet option. Copy the token into `src/data/site.ts` (`integrations.webAnalyticsToken`) or into the repository variable `PUBLIC_CF_ANALYTICS_TOKEN`. The Content Security Policy in `public/_headers` already allows it.

### 5. Secrets

Generate random values with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

```
npx wrangler pages secret put TOKEN_SECRET     --project-name cornerstonetech   # signs email links; 32+ random characters
npx wrangler pages secret put IP_SALT          --project-name cornerstonetech   # random
npx wrangler pages secret put TURNSTILE_SECRET --project-name cornerstonetech
npx wrangler pages secret put RESEND_API_KEY   --project-name cornerstonetech
npx wrangler pages secret put GITHUB_CLIENT_ID     --project-name cornerstonetech   # step 7
npx wrangler pages secret put GITHUB_CLIENT_SECRET --project-name cornerstonetech   # step 7
```

Changing `TOKEN_SECRET` invalidates every link already sent, including unsubscribe links, so set it once.

### 6. Protect the dashboard and the editor (Cloudflare Access with GitHub sign-in)

This is the recommended, most secure setup ("Option A"): one GitHub login with two-factor authentication, checked by Cloudflare before `/admin/` or `/cms/` even loads, and checked again by GitHub before anything is saved.

1. **GitHub two-factor:**
   - Go to GitHub, then **Settings → Password and authentication → Enable two-factor authentication**.
   - Add a **passkey** (Windows Hello, Face ID or a phone) and **Google Authenticator** as a backup.
   - Save the recovery codes somewhere safe.
2. **Zero Trust:**
   - In the Cloudflare dashboard, open **Zero Trust**, choose the **Free** plan, and choose a team name (for example `cornerstonetech`). The team domain is then `cornerstonetech.cloudflareaccess.com`.
   - In GitHub, go to **Settings → Developer settings → OAuth Apps → New OAuth App** and create:
     - Name: `Cornerstone Access`
     - Homepage: `https://cornerstonetech.co.in`
     - Callback: `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`
   - Back in Zero Trust, go to **Settings → Authentication → Login methods → Add new → GitHub** and paste its client ID and secret.
3. **Access application:**
   - Go to **Access → Applications → Add an application → Self-hosted**.
   - Name it `Cornerstone private` and add four destinations on `cornerstonetech.co.in`, with the paths `admin`, `api/admin`, `cms` and `api/cms`.
   - For identity providers, choose **GitHub** only.
   - Add a policy: **Allow**, Include → **Emails** → your address. That's the primary email of your GitHub account.
   - Copy the application's **AUD tag**.
4. Put the AUD tag in `ACCESS_AUD` and the team domain in `ACCESS_TEAM_DOMAIN` in `wrangler.toml`, then deploy. The Functions verify the Access token on `/admin/`, `/api/admin/`, `/cms/` and `/api/cms/`. The editor's checks switch on automatically once both values are set, so it keeps working until then.

The Functions also verify the Access token themselves, so these pages stay closed on `*.pages.dev` addresses and if the Access application is ever removed.

### 7. Content editor (Sveltia CMS) GitHub sign-in

1. In GitHub, go to **Settings → Developer settings → OAuth Apps → New OAuth App** and create:
   - Name: `Cornerstone Tech editor`
   - Homepage: `https://cornerstonetech.co.in`
   - Callback: `https://cornerstonetech.co.in/api/cms/callback`
2. Generate a client secret and store both values:
   `npx wrangler pages secret put GITHUB_CLIENT_ID --project-name cornerstonetech` and `npx wrangler pages secret put GITHUB_CLIENT_SECRET --project-name cornerstonetech`. Then redeploy.
3. Only GitHub accounts listed in `CMS_ALLOWED_USERS` (`wrangler.toml`; currently `andrewvijaykumars`) can sign in. Others are refused and their token is revoked. They also need **write** access to the repository to save.

The editor is branded **Cornerstone Tech** (`app_title` in `public/cms/config.yml`) and is an installable app with its own manifest (`public/cms/manifest.webmanifest`, scope `/cms/`). The leads dashboard is a second installable app, **Cornerstone Leads** (`public/admin/manifest.webmanifest`, scope `/admin/`). Both manifests are fetched with credentials, so they work behind Cloudflare Access. To install either one, sign in first, then:
- **Chrome or Edge:** use the install icon in the address bar.
- **iPhone or iPad:** use **Share → Add to Home Screen**.
- **Android:** use **⋮ → Install app**.

Until the GitHub OAuth app exists, sign in with **Sign In Using Access Token**, using a fine-grained token limited to this repository with **Contents: Read and write**.

The CMS is pinned to a fixed version with an integrity hash in `public/cms/index.html`. To upgrade it, change the version and recompute the hash:
`curl -sL https://unpkg.com/@sveltia/cms@<version>/dist/sveltia-cms.js | openssl dgst -sha384 -binary | openssl base64 -A`.

### 8. Automatic deploys

The CMS saves to GitHub, so the site must rebuild on every push.
1. Create a Cloudflare API token with **Account > Cloudflare Pages: Edit** and **Account > D1: Edit**.
2. In GitHub, add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
3. Add the repository variable `CF_DEPLOY=true`, plus the optional `PUBLIC_TURNSTILE_SITE_KEY` and `PUBLIC_CF_ANALYTICS_TOKEN`.

`deploy.yml` then checks, tests, migrates the database and deploys on each push to `main`. `maintenance.yml` runs the retention job every night. `npm run deploy` still works for manual deploys.

## Publishing

1. **Whitepaper:**
   1. Upload the PDF on the `/admin/` page under "Upload a whitepaper PDF", with a key such as `whitepapers/ai-readiness-playbook.pdf`.
   2. In `/cms/`, go to **Whitepapers**, choose **New**, fill in the fields, put the same key in **PDF file key**, and switch **Draft** off.
2. **Article:** in `/cms/`, go to **Articles** and choose **New**. Optionally pick a **Related whitepaper** to show the download offer under the article. Switch **Draft** off to publish.
3. Saving commits to `main`. The site is live a couple of minutes later.
4. Share the article from its own share buttons, so the visits it brings are attributed to the right network.

Drafts never appear in production. They do appear in `npm run dev`.

## Working with leads

* **Alerts:** `letsconnect@` gets an email for each newly confirmed lead, and again when a lead turns hot.
* **Dashboard (`/admin/`):**
  * Visitors, page views, articles read, new leads, downloads and hot leads for a chosen period.
  * Top pages and traffic sources.
  * A searchable lead list, sorted by score. Click a lead to see their consents and full activity timeline.
* **Export:** **Export CSV** downloads every lead for a CRM or a spreadsheet. Cells are protected against spreadsheet formula injection.
* **Newsletter sending:**
  1. Export the CSV and filter `status = confirmed` and `newsletter = yes`.
  2. Import it into your email tool (for example Resend Audiences, or Zoho Campaigns if you upgrade).
  3. Always include an unsubscribe link, and remove anyone who unsubscribed in either place before each send.
* **Requests from people:** for access, use the lead's timeline. To erase someone, open the lead and choose **Delete all data for this person**; this removes their lead record, consents, downloads, linked visitors and activity.
* **Retention:** applied automatically. Unconfirmed sign-ups are deleted after 30 days, raw activity after 13 months.

## Local development and tests

```
cp .dev.vars.example .dev.vars              # local secrets: emails are printed, not sent; admin open on localhost
# uncomment [[r2_buckets]] in wrangler.toml for local whitepaper downloads (local R2 works without enabling it on the account)
npm run db:migrate:local
npx wrangler r2 object put cornerstone-whitepapers/whitepapers/ai-readiness-playbook.pdf --file some.pdf --local
PUBLIC_SHOW_DRAFTS=1 npm run build          # include the sample draft article and whitepaper
npx wrangler pages dev dist --port 8788     # site + Functions + local D1/R2 at http://127.0.0.1:8788

npm run test:unit                           # tokens, scoring, validation
npm run test:api                            # end-to-end lead pipeline (needs the dev server above)
npm run test:fuzz -- http://127.0.0.1:8788  # 35 hostile/malformed requests: never a 500 or reflected markup
node tests/funnel-check.mjs                 # real browser: Turnstile, whitepaper form, dashboard (dev server above)
npx playwright install webkit firefox       # once, for the cross-device sweep
npx wrangler pages dev dist --port 8788 --local-protocol https   # HTTPS so Safari/WebKit honours the production CSP
npm run test:devices                        # 19 phones/tablets/laptops/TVs x every page on Edge, WebKit and Firefox:
                                            # overlays covering controls, stuck intro, overflow, console errors, mobile menu
                                            # (PROFILES=regex, QUICK=1 for key pages only; report in test-results/devices.json)
npm test                                    # Playwright: pages, sharing, forms, privacy controls (static server)
node tests/audit.mjs                        # links, headings, overflow, tap targets (static server on :4321)
```

In local mode, emails are captured and shown at `http://127.0.0.1:8788/api/dev/outbox`. That endpoint only works on localhost with `EMAIL_PROVIDER=log`.
