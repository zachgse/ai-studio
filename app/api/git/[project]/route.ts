import { commit, gitInit, gitState } from '@/lib/server/git';
import { getProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ project: string }> };

/** Branch and changed files (against HEAD, plus untracked). */
export async function GET(_req: Request, ctx: Ctx) {
  const project = await getProject((await ctx.params).project);
  if (!project) return fail(404, 'project not found');
  try {
    return Response.json({ ok: true, git: await gitState(project.dir) });
  } catch (e) {
    return fail(500, (e as Error).message);
  }
}

/**
 * POST { action: 'init' }: git init.
 * POST { action: 'commit', message, files? }: stage everything (or those changed files) and commit.
 */
export async function POST(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const project = await getProject((await ctx.params).project);
  if (!project) return fail(404, 'project not found');
  const body = await readBody(req);
  try {
    if (body?.action === 'init') {
      await gitInit(project.dir);
      return Response.json({ ok: true });
    }
    if (body?.action === 'commit') {
      const message = str(body.message, 5000);
      if (!message) return fail(400, 'a commit message is required');
      const files = Array.isArray(body.files) ? body.files.filter((f): f is string => typeof f === 'string') : undefined;
      return Response.json({ ok: true, hash: await commit(project.dir, message, files) });
    }
    return fail(400, 'unknown action');
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}
