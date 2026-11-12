/**
 * Mind Log sync server — a Cloudflare Worker + D1 (SQLite).
 *
 * One endpoint: POST /api/sync { cursor, changes } -> { cursor, changes, more }
 *   - `changes` from the client are applied last-writer-wins on `updatedAt`.
 *   - every accepted write gets a new, ever-increasing `seq`.
 *   - the response holds every row with seq > cursor, so a device catches up in one round trip.
 * The server never parses `payload`; it could be end-to-end encrypted without touching this file.
 * Everything else (the app itself) is served from static assets.
 */

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SYNC_TOKEN: string;
}

interface WireEntry {
  id: string;
  updatedAt: number;
  deleted: boolean;
  payload: string;
}

const PAGE_SIZE = 500;
const MAX_CHANGES = 500;
const MAX_PAYLOAD = 1_000_000; // ~1 MB of text per entry
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

const UPSERT = `
INSERT INTO entries (id, updated_at, deleted, payload, seq)
VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(seq), 0) + 1 FROM entries))
ON CONFLICT(id) DO UPDATE SET
  updated_at = excluded.updated_at,
  deleted    = excluded.deleted,
  payload    = excluded.payload,
  seq        = excluded.seq
WHERE excluded.updated_at > entries.updated_at`;

const PULL = `SELECT id, updated_at, deleted, payload, seq FROM entries WHERE seq > ?1 ORDER BY seq LIMIT ?2`;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

async function authorized(req: Request, env: Env): Promise<boolean> {
  const header = req.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!env.SYNC_TOKEN || !token) return false;
  const enc = new TextEncoder();
  // Hash both sides so the comparison is constant-time regardless of length.
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(token)),
    crypto.subtle.digest('SHA-256', enc.encode(env.SYNC_TOKEN)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function validChange(c: unknown): c is WireEntry {
  const w = c as WireEntry;
  return (
    !!w &&
    typeof w.id === 'string' &&
    ID_RE.test(w.id) &&
    Number.isSafeInteger(w.updatedAt) &&
    w.updatedAt > 0 &&
    typeof w.deleted === 'boolean' &&
    typeof w.payload === 'string' &&
    w.payload.length <= MAX_PAYLOAD
  );
}

export async function handleSync(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!(await authorized(req, env))) return json({ error: 'unauthorized' }, 401);

  let body: { cursor?: unknown; changes?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  const cursor = Number.isSafeInteger(body.cursor) && (body.cursor as number) >= 0 ? (body.cursor as number) : 0;
  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length > MAX_CHANGES) return json({ error: `at most ${MAX_CHANGES} changes per request` }, 413);
  if (!changes.every(validChange)) return json({ error: 'invalid change' }, 400);

  if (changes.length) {
    const stmt = env.DB.prepare(UPSERT);
    // A batch runs as one transaction; statements execute in order, so each gets the next seq.
    await env.DB.batch(
      (changes as WireEntry[]).map((c) => stmt.bind(c.id, c.updatedAt, c.deleted ? 1 : 0, c.deleted ? '' : c.payload)),
    );
  }

  const { results } = await env.DB.prepare(PULL)
    .bind(cursor, PAGE_SIZE + 1)
    .all<{ id: string; updated_at: number; deleted: number; payload: string; seq: number }>();
  const more = results.length > PAGE_SIZE;
  const rows = more ? results.slice(0, PAGE_SIZE) : results;
  return json({
    cursor: rows.length ? rows[rows.length - 1].seq : cursor,
    more,
    changes: rows.map((r) => ({ id: r.id, updatedAt: r.updated_at, deleted: r.deleted === 1, payload: r.payload })),
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/sync') return handleSync(req, env);
    if (url.pathname === '/api/health') return json({ ok: true });
    if (url.pathname.startsWith('/api/')) return json({ error: 'not found' }, 404);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
