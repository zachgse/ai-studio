import { getSettings, saveSettings } from '@/lib/server/registry';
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
  const settings = await saveSettings({
    ...(str(body.projectsRoot, 1000) ? { projectsRoot: str(body.projectsRoot, 1000) } : {}),
    ...(typeof body.notifications === 'boolean' ? { notifications: body.notifications } : {}),
  });
  return Response.json({ ok: true, settings });
}
