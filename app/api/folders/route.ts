import { listFolders } from '@/lib/server/folders';
import { checkRequest, fail, readBody } from '@/lib/server/request';

export const dynamic = 'force-dynamic';

/**
 * POST { path }: the folders inside `path`, for the wizard's folder browser; '' lists the drives.
 * POST, not GET, so another site can't trigger disk access with a plain link or image.
 */
export async function POST(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  if (typeof body?.path !== 'string' || body.path.length > 1000) return fail(400, 'path is required');
  try {
    return Response.json({ ok: true, ...(await listFolders(body.path)) });
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}
