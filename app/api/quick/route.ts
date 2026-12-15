import { getQuickProject } from '@/lib/server/registry';

export const dynamic = 'force-dynamic';

/** The scratch project behind Quick thread. Its past threads are the Claude Code sessions run in its folder. */
export async function GET() {
  return Response.json({ ok: true, project: await getQuickProject() });
}
