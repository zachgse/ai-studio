import { getSettings, saveSettings } from '@/lib/server/registry';
import { localPath } from '@/lib/server/folders';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ ok: true, settings: await getSettings() });
}

export async function PATCH(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  if (!body) return fail(400, 'invalid body');
  // '' goes back to the default location; undefined leaves it alone.
  let boilerplateDir: string | undefined;
  if (typeof body.boilerplateDir === 'string') {
    try {
      boilerplateDir = body.boilerplateDir.trim() && localPath(body.boilerplateDir.slice(0, 1000));
    } catch (e) {
      return fail(400, (e as Error).message);
    }
  }
  const settings = await saveSettings({
    ...(boilerplateDir === undefined ? {} : { boilerplateDir }),
    ...(str(body.projectsRoot, 1000) ? { projectsRoot: str(body.projectsRoot, 1000) } : {}),
    ...(typeof body.notifications === 'boolean' ? { notifications: body.notifications } : {}),
  });
  return Response.json({ ok: true, settings });
}
