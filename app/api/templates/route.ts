import { DOC_KEYS } from '@/lib/docs';
import { getTemplate, saveTemplate } from '@/lib/server/docs';
import { checkRequest, fail, readBody } from '@/lib/server/request';
import type { DocKey } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  const templates = await Promise.all(DOC_KEYS.map(async (key) => ({ key, ...(await getTemplate(key)) })));
  return Response.json({ ok: true, templates });
}

/** PUT { key, content }: save your version; { key, content: null } resets to the default. */
export async function PUT(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  const key = body?.key as DocKey;
  if (!DOC_KEYS.includes(key) || (body?.content !== null && typeof body?.content !== 'string')) return fail(400, 'key and content are required');
  if (typeof body.content === 'string' && body.content.length > 100_000) return fail(413, 'template too large');
  await saveTemplate(key, body.content as string | null);
  return Response.json({ ok: true, template: { key, ...(await getTemplate(key)) } });
}
