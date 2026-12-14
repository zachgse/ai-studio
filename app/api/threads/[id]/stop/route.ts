import { checkRequest } from '@/lib/server/request';
import { stop } from '@/lib/server/runner';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  return Response.json({ ok: await stop((await ctx.params).id) });
}
