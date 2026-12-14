import { DOC_KEYS } from '@/lib/docs';
import { readDocs, writeDoc } from '@/lib/server/docs';
import { getProject, updateProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody } from '@/lib/server/request';
import type { DocKey } from '@/lib/types';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ project: string }> };

/** The project's six docs: which exist, and their content. */
export async function GET(_req: Request, ctx: Ctx) {
  const project = await getProject((await ctx.params).project);
  if (!project) return fail(404, 'project not found');
  return Response.json({ ok: true, docs: await readDocs(project), review: project.docsReview ?? null });
}

/** PUT { key, content }: save one doc. */
export async function PUT(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const project = await getProject((await ctx.params).project);
  const body = await readBody(req);
  const key = body?.key as DocKey;
  if (!project || !DOC_KEYS.includes(key) || typeof body?.content !== 'string') return fail(400, 'project, key and content are required');
  if (body.content.length > 500_000) return fail(413, 'doc too large');
  await writeDoc(project, key, body.content);
  if (!project.docs.includes(key)) await updateProject(project.id, (p) => void p.docs.push(key));
  return Response.json({ ok: true });
}
