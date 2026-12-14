import { addProject, listProjects } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ ok: true, projects: await listProjects() });
}

/** Add an existing folder to the registry: { dir, name? }. */
export async function POST(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  const dir = str(body?.dir, 1000);
  if (!dir) return fail(400, 'dir is required');
  try {
    return Response.json({ ok: true, project: await addProject({ dir, name: str(body?.name, 100) }) });
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}
