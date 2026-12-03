import type { Env } from './env.ts';
import { sha256 } from './http.ts';

/** Fixed-window counter in D1. Returns true when the caller is still within the limit. */
export async function allow(env: Env, bucket: string, id: string, limit: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const win = Math.floor(now / windowMs) * windowMs;
  const key = `${bucket}:${await sha256(`${id}|${env.IP_SALT ?? ''}`)}`;
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key, win, count) VALUES (?1, ?2, 1)
     ON CONFLICT (key) DO UPDATE SET count = CASE WHEN win = excluded.win THEN count + 1 ELSE 1 END, win = excluded.win
     RETURNING count`,
  )
    .bind(key, win)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= limit;
}
