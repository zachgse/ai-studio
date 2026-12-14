import type { PermissionMode } from '@/lib/events';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import { setMode } from '@/lib/server/runner';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };
const MODES: PermissionMode[] = ['default', 'acceptEdits', 'plan'];

/** POST { project, mode }: change the permission mode (saved on the project, applied to a live run). */
export async function POST(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  const project = str(body?.project, 50);
  const mode = body?.mode as PermissionMode;
  if (!project || !MODES.includes(mode)) return fail(400, 'project and a valid mode are required');
  try {
    await setMode((await ctx.params).id, project, mode);
  } catch (e) {
    return fail(404, (e as Error).message);
  }
  return Response.json({ ok: true });
}
