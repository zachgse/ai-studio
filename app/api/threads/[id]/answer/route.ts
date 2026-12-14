import { answer } from '@/lib/server/pending';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';

export const dynamic = 'force-dynamic';

/**
 * POST { askId, kind, ... }:
 * - permission: { decision: 'once' | 'session' | 'deny', note? }
 * - question:   { answers: { [question]: string } } or { answers: null } to dismiss
 * - plan:       { approve: boolean, note? }
 */
export async function POST(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  const askId = str(body?.askId, 50);
  if (!body || !askId) return fail(400, 'askId is required');
  const note = str(body.note, 2000);
  let ok = false;
  if (body.kind === 'permission') {
    const d = body.decision;
    if (d !== 'once' && d !== 'session' && d !== 'deny') return fail(400, 'invalid decision');
    ok = answer(askId, 'permission', { decision: d, note });
  } else if (body.kind === 'question') {
    const a = body.answers;
    if (a === null) ok = answer(askId, 'question', null);
    else if (a && typeof a === 'object' && !Array.isArray(a) && Object.values(a).every((v) => typeof v === 'string')) {
      const answers = Object.fromEntries(Object.entries(a as Record<string, string>).map(([k, v]) => [k, v.slice(0, 2000)]));
      ok = answer(askId, 'question', { answers });
    } else return fail(400, 'invalid answers');
  } else if (body.kind === 'plan') {
    ok = answer(askId, 'plan', { approve: body.approve === true, note });
  } else return fail(400, 'invalid kind');
  return ok ? Response.json({ ok: true }) : fail(404, 'that request is no longer open');
}
