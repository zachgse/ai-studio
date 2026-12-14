import { APPROVE_MESSAGE } from '@/lib/server/docs';
import { getProject, updateProject } from '@/lib/server/registry';
import { checkRequest, fail } from '@/lib/server/request';
import { isRunning, send } from '@/lib/server/runner';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ project: string }> };

/** POST: the user approves the drafted docs; the drafting thread starts building in the project's own mode. */
export async function POST(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const project = await getProject((await ctx.params).project);
  if (!project?.docsReview) return fail(400, 'no docs are waiting for review');
  const { threadId } = project.docsReview;
  if (isRunning(threadId)) return fail(409, 'Weeblet is still drafting');
  const fresh = await updateProject(project.id, (p) => {
    delete p.docsReview;
  });
  await send(fresh, threadId, APPROVE_MESSAGE, { echo: true });
  return Response.json({ ok: true, threadId });
}
