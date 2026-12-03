/// <reference types="@cloudflare/workers-types" />

export interface Env {
  DB: D1Database;
  /** Optional until R2 is enabled on the account (see docs/LEADS.md). */
  WHITEPAPERS?: R2Bucket;
  ASSETS: Fetcher;

  SITE_URL: string;
  EMAIL_FROM: string;
  EMAIL_REPLY_TO: string;
  ALERT_TO: string;
  /** 'resend' in production; 'log' prints emails to the console (local development and tests only). */
  EMAIL_PROVIDER?: string;

  // Secrets (wrangler pages secret put ... / .dev.vars locally)
  TOKEN_SECRET: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET?: string;
  IP_SALT?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;

  // Cloudflare Access (admin)
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;

  // Development switches; never set these in production.
  ADMIN_DEV_BYPASS?: string;
  ALLOW_DRAFTS?: string;
  GITHUB_OAUTH_SCOPE?: string;
  /** Comma-separated GitHub usernames allowed to sign in to /cms/. Empty means any account with repo write access. */
  CMS_ALLOWED_USERS?: string;
}

export type Ctx = EventContext<Env, string, Record<string, unknown>>;
