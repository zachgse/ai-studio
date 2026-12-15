import { syncProjects } from '@/lib/server/registry';

export const dynamic = 'force-dynamic';

/** Every folder in the projects folder, plus projects created elsewhere. */
export async function GET() {
  return Response.json({ ok: true, projects: await syncProjects() });
}
