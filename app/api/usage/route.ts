import { getUsage } from '@/lib/server/usage';

export const dynamic = 'force-dynamic';

/** GET plan limits (cached a minute). ?refresh=1 asks for fresh numbers (still throttled to one per 10s). */
export async function GET(req: Request) {
  const usage = await getUsage(new URL(req.url).searchParams.get('refresh') === '1');
  return Response.json({ ok: true, usage });
}
