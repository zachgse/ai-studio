import { getProject, removeProject, updateProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import type { Effort } from '@/lib/types';
import type { PermissionMode } from '@/lib/events';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

const MODES: PermissionMode[] = ['default', 'acceptEdits', 'plan'];
const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export async function GET(_req: Request, ctx: Ctx) {
  const project = await getProject((await ctx.params).id);
  return project ? Response.json({ ok: true, project }) : fail(404, 'project not found');
}

/** Change project settings: { name?, mode?, model?, effort?, pinnedSkills? }. */
export async function PATCH(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  if (!body) return fail(400, 'invalid body');
  try {
    const project = await updateProject((await ctx.params).id, (p) => {
      const name = str(body.name, 100);
      if (name) p.name = name;
      if (MODES.includes(body.mode as PermissionMode)) p.mode = body.mode as PermissionMode;
      if (body.model === null) delete p.model;
      else if (str(body.model, 100)) p.model = str(body.model, 100);
      if (EFFORTS.includes(body.effort as Effort)) p.effort = body.effort as Effort;
      if (Array.isArray(body.pinnedSkills)) p.pinnedSkills = body.pinnedSkills.filter((s): s is string => typeof s === 'string').slice(0, 20);
    });
    return Response.json({ ok: true, project });
  } catch (e) {
    return fail(404, (e as Error).message);
  }
}

/** Remove from the registry; the folder stays. */
export async function DELETE(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  await removeProject((await ctx.params).id);
  return Response.json({ ok: true });
}
