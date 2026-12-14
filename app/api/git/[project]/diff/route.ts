import { fileDiff } from '@/lib/server/git';
import { getProject } from '@/lib/server/registry';
import { fail } from '@/lib/server/request';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ project: string }> };

/** GET ?path=<changed file>: its diff as numbered lines. */
export async function GET(req: Request, ctx: Ctx) {
  const project = await getProject((await ctx.params).project);
  const file = new URL(req.url).searchParams.get('path');
  if (!project || !file) return fail(400, 'project and path are required');
  try {
    return Response.json({ ok: true, lines: await fileDiff(project.dir, file) });
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}
