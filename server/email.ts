import type { Env } from './env.ts';
import { esc } from './validate.ts';

export type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl?: string;
};

/** Last emails sent in 'log' mode, exposed to local tests only. */
export const outbox: Mail[] = [];

export async function sendMail(env: Env, mail: Mail): Promise<void> {
  if (env.EMAIL_PROVIDER === 'log') {
    outbox.push(mail);
    if (outbox.length > 20) outbox.shift();
    console.log(`[email] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
    return;
  }
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not configured.');
  const headers: Record<string, string> = {};
  if (mail.unsubscribeUrl) {
    headers['List-Unsubscribe'] = `<${mail.unsubscribeUrl}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [mail.to],
      reply_to: env.EMAIL_REPLY_TO,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers,
    }),
  });
  if (!res.ok) throw new Error(`Email provider error ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

function layout(title: string, bodyHtml: string, footerHtml: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;background:#f4f6fb;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1b2033">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#05070f;padding:20px 28px;color:#ffffff;font-size:18px;font-weight:700;letter-spacing:.02em">Cornerstone <span style="color:#22d3ee">Tech Advisory</span></td></tr>
<tr><td style="padding:28px;font-size:16px;line-height:1.6">${bodyHtml}</td></tr>
<tr><td style="padding:18px 28px;background:#f8f9fd;font-size:12px;line-height:1.5;color:#5b6380">${footerHtml}</td></tr>
</table></td></tr></table></body></html>`;
}

// The visible link opens the confirmation page; the List-Unsubscribe header must point at the POST endpoint.
const oneClick = (pageUrl: string) => pageUrl.replace('/unsubscribe/?t=', '/api/unsubscribe?t=');

const button = (href: string, label: string) =>
  `<p style="margin:28px 0"><a href="${esc(href)}" style="background:#22d3ee;color:#031018;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px;display:inline-block">${esc(label)}</a></p>`;

const legal = (site: string) =>
  `Cornerstone Tech Advisory LLP · <a href="${esc(site)}/privacy/" style="color:#5b6380">Privacy policy</a>`;

export function confirmEmail(opts: { site: string; name: string | null; link: string; whitepaper?: string }): Omit<Mail, 'to'> {
  const hello = opts.name ? `Hello ${opts.name},` : 'Hello,';
  const what = opts.whitepaper ? `your copy of “${opts.whitepaper}”` : 'our insights';
  const subject = opts.whitepaper ? `Confirm your email to get “${opts.whitepaper}”` : 'Please confirm your subscription';
  const html = layout(
    subject,
    `<p>${esc(hello)}</p><p>Thank you for your interest. Please confirm your email address and we will send ${esc(what)} straight away.</p>${button(opts.link, 'Confirm my email')}<p style="font-size:14px;color:#5b6380">This link works for 7 days. If you did not ask for this, you can safely ignore this email and nothing more will be sent.</p>`,
    legal(opts.site),
  );
  const text = `${hello}\n\nPlease confirm your email address and we will send ${what} straight away:\n\n${opts.link}\n\nThis link works for 7 days. If you did not ask for this, ignore this email.\n\nCornerstone Tech Advisory LLP`;
  return { subject, html, text };
}

export function whitepaperEmail(opts: { site: string; name: string | null; title: string; link: string; unsubscribe: string }): Omit<Mail, 'to'> {
  const hello = opts.name ? `Hello ${opts.name},` : 'Hello,';
  const subject = `Your whitepaper: ${opts.title}`;
  const html = layout(
    subject,
    `<p>${esc(hello)}</p><p>Here is your copy of <strong>${esc(opts.title)}</strong>. We hope it is useful.</p>${button(opts.link, 'Download the PDF')}<p style="font-size:14px;color:#5b6380">The download link works for 7 days.</p><p>If anything in it sparks a question about your own organisation, just reply to this email. A real person will read it.</p>`,
    `${legal(opts.site)} · <a href="${esc(opts.unsubscribe)}" style="color:#5b6380">Unsubscribe</a>`,
  );
  const text = `${hello}\n\nHere is your copy of "${opts.title}":\n\n${opts.link}\n\nThe link works for 7 days. Questions? Just reply to this email.\n\nUnsubscribe: ${opts.unsubscribe}\n\nCornerstone Tech Advisory LLP`;
  return { subject, html, text, unsubscribeUrl: oneClick(opts.unsubscribe) };
}

export function welcomeEmail(opts: { site: string; name: string | null; unsubscribe: string }): Omit<Mail, 'to'> {
  const hello = opts.name ? `Hello ${opts.name},` : 'Hello,';
  const subject = 'You are subscribed to Cornerstone Insights';
  const html = layout(
    subject,
    `<p>${esc(hello)}</p><p>Thank you for subscribing. About once a month we will send you our latest articles and whitepapers on the technology shaping how organisations work.</p>${button(`${opts.site}/insights/`, 'Read the latest insights')}`,
    `${legal(opts.site)} · <a href="${esc(opts.unsubscribe)}" style="color:#5b6380">Unsubscribe</a>`,
  );
  const text = `${hello}\n\nThank you for subscribing to Cornerstone Insights. About once a month we will send our latest articles and whitepapers.\n\n${opts.site}/insights/\n\nUnsubscribe: ${opts.unsubscribe}`;
  return { subject, html, text, unsubscribeUrl: oneClick(opts.unsubscribe) };
}

export function alertEmail(opts: { site: string; heading: string; rows: [string, string][] }): Omit<Mail, 'to'> {
  const table = opts.rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5b6380">${esc(k)}</td><td style="padding:4px 0"><strong>${esc(v)}</strong></td></tr>`).join('');
  const html = layout(opts.heading, `<p><strong>${esc(opts.heading)}</strong></p><table role="presentation">${table}</table>${button(`${opts.site}/admin/`, 'Open the leads dashboard')}`, 'Internal notification');
  const text = `${opts.heading}\n\n${opts.rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${opts.site}/admin/`;
  return { subject: `[Lead] ${opts.heading}`, html, text };
}
