import type { Ctx } from '../../../server/env.ts';
import { json } from '../../../server/http.ts';

const MAX = 50 * 1024 * 1024;

export const onRequestPut = async ({ request, env }: Ctx) => {
  const key = new URL(request.url).searchParams.get('key') ?? '';
  if (!/^whitepapers\/[a-z0-9-]{1,100}\.pdf$/.test(key)) return json({ ok: false, message: 'Key must look like whitepapers/my-paper.pdf' }, 400);
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX) return json({ ok: false, message: 'PDF must be under 50 MB.' }, 413);

  const buf = await request.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX) return json({ ok: false, message: 'PDF must be under 50 MB.' }, 413);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(5, buf.byteLength))) !== '%PDF-') return json({ ok: false, message: 'That file is not a PDF.' }, 415);
  if (!env.WHITEPAPERS) return json({ ok: false, message: 'File storage (R2) is not enabled yet. See docs/LEADS.md.' }, 503);

  await env.WHITEPAPERS.put(key, buf, { httpMetadata: { contentType: 'application/pdf' } });
  return json({ ok: true, key, size: buf.byteLength });
};
