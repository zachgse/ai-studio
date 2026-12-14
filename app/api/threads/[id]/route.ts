import { getProject, updateProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import { isRunning, stop } from '@/lib/server/runner';
import { deleteThreadSession, getHistory, renameThread } from '@/lib/server/sessions';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

const projectOf = async (req: Request) => getProject(new URL(req.url).searchParams.get('project') ?? '');

/** GET ?project=<id>: the thread's history. */
export async function GET(req: Request, ctx: Ctx) {
  const project = await projectOf(req);
  if (!project) return fail(404, 'project not found');
  const id = (await ctx.params).id;
  const meta = project.threads[id] ?? null;
  const running = isRunning(id);
  const last = meta?.lastState ?? 'idle';
  // Marked running/waiting with no live run: a server restart cut it off.
  const state = running ? last : last === 'running' || last === 'waiting' ? 'interrupted' : last;
  return Response.json({ ok: true, items: await getHistory(project, id), running, state, meta });
}

/** PATCH ?project=<id> { title }. */
export async function PATCH(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const project = await projectOf(req);
  const title = str((await readBody(req))?.title, 100);
  if (!project || !title) return fail(400, 'project and title are required');
  const id = (await ctx.params).id;
  await updateProject(project.id, (p) => {
    if (p.threads[id]) p.threads[id].title = title;
  });
  await renameThread(project, id, title);
  return Response.json({ ok: true });
}

/** DELETE ?project=<id>: stops the run, removes the metadata and the SDK session file. */
export async function DELETE(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const project = await projectOf(req);
  if (!project) return fail(404, 'project not found');
  const id = (await ctx.params).id;
  await stop(id);
  await updateProject(project.id, (p) => {
    delete p.threads[id];
  });
  await deleteThreadSession(project, id);
  return Response.json({ ok: true });
}
