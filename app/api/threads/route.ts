import { randomUUID } from 'node:crypto';
import { getProject, newThreadMeta, updateProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import { runningThreads } from '@/lib/server/runner';
import { listThreads } from '@/lib/server/sessions';

export const dynamic = 'force-dynamic';

/** GET ?project=<id>: the project's threads, newest first. */
export async function GET(req: Request) {
  const project = await getProject(new URL(req.url).searchParams.get('project') ?? '');
  if (!project) return fail(404, 'project not found');
  const running = new Set(runningThreads());
  const threads = (await listThreads(project)).map((t) => ({
    ...t,
    // A thread marked running/waiting with no live run was cut off by a server restart.
    state: running.has(t.id) ? t.state : t.state === 'running' || t.state === 'waiting' ? 'interrupted' : t.state,
  }));
  return Response.json({ ok: true, threads });
}

/** POST { project, title? }: a new, empty thread. Its id becomes the SDK session id. */
export async function POST(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  const projectId = str(body?.project, 50);
  if (!projectId) return fail(400, 'project is required');
  const id = randomUUID();
  try {
    await updateProject(projectId, (p) => {
      p.threads[id] = { ...newThreadMeta(), ...(str(body?.title, 100) ? { title: str(body?.title, 100) } : {}) };
    });
  } catch {
    return fail(404, 'project not found');
  }
  return Response.json({ ok: true, id });
}
