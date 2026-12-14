import { listFiles, listSkills, rankFiles } from '@/lib/server/catalog';
import { getProject } from '@/lib/server/registry';
import { fail } from '@/lib/server/request';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ project: string }> };

/** GET ?kind=skills → all skills. GET ?kind=files&q= → up to 30 matching project files. */
export async function GET(req: Request, ctx: Ctx) {
  const project = await getProject((await ctx.params).project);
  if (!project) return fail(404, 'project not found');
  const url = new URL(req.url);
  if (url.searchParams.get('kind') === 'skills') return Response.json({ ok: true, skills: await listSkills(project.dir) });
  const q = (url.searchParams.get('q') ?? '').slice(0, 200);
  return Response.json({ ok: true, files: rankFiles(await listFiles(project.dir), q) });
}
