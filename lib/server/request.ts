import 'server-only';

// Request checks for every API route (ported from ai-agency lib/guard.ts).
// - Non-GET requests need a JSON content type: another site's plain form or no-cors fetch can't send one without a preflight.
// - If the browser sends an Origin, it must be this server's own.
// - Optional STUDIO_TOKEN for callers that aren't the page (scripts); same-origin page requests skip it.
export function checkRequest(req: Request): Response | null {
  if (req.method !== 'GET' && !(req.headers.get('content-type') ?? '').includes('application/json')) {
    return fail(415, 'content-type must be application/json');
  }
  const origin = req.headers.get('origin');
  let sameOrigin = false;
  if (origin) {
    try {
      sameOrigin = new URL(origin).host === req.headers.get('host');
    } catch {}
    if (!sameOrigin) return fail(403, 'cross-origin request refused');
  }
  const token = process.env.STUDIO_TOKEN;
  if (token && !sameOrigin && req.headers.get('x-studio-token') !== token) return fail(401, 'unauthorized');
  return null;
}

export const fail = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/** Parse a JSON object body (max 1 MB). Returns null when it isn't one. */
export async function readBody(req: Request, maxChars = 1_000_000): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > maxChars) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const str = (v: unknown, max = 500): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
