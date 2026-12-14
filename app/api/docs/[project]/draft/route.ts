import { randomUUID } from 'node:crypto';
import { DOC_KEYS } from '@/lib/docs';
import { importPrompt, readDocs } from '@/lib/server/docs';
import { getProject, newThreadMeta, updateProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import { send } from '@/lib/server/runner';
import type { DocKey } from '@/lib/types';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ project: string }> };

/** POST { docs?, brief? }: for an existing folder, read the code and draft the missing docs in a new thread. */
export async function POST(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const project = await getProject((await ctx.params).project);
  if (!project) return fail(404, 'project not found');
  const body = await readBody(req);
  const existing = new Set((await readDocs(project)).filter((d) => d.exists).map((d) => d.key));
  const wanted = Array.isArray(body?.docs) ? (body.docs as DocKey[]).filter((k) => DOC_KEYS.includes(k)) : DOC_KEYS;
  const missing = wanted.filter((k) => !existing.has(k));
  if (!missing.length) return fail(400, 'every selected doc already exists');

  const threadId = randomUUID();
  const fresh = await updateProject(project.id, (p) => {
    p.threads[threadId] = { ...newThreadMeta(), title: 'Draft the missing docs' };
    p.docs = [...new Set([...p.docs, ...existing, ...missing])];
    p.docsReview = { threadId, startedAt: new Date().toISOString() };
  });
  // Drafting writes only the doc files, inside the project: no need to ask per file.
  try {
    await send(fresh, threadId, await importPrompt(fresh, missing, str(body?.brief, 20_000) ?? ''), { mode: 'acceptEdits', echo: true });
  } catch (e) {
    // Don't leave the project waiting for a review of drafts that never started.
    await updateProject(fresh.id, (p) => {
      delete p.docsReview;
    }).catch(() => {});
    return fail(500, `Could not start drafting: ${(e as Error).message}`);
  }
  return Response.json({ ok: true, threadId, drafting: missing });
}
