import { findThread, getProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import { send, type ImageInput } from '@/lib/server/runner';

const TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const MAX_IMAGES = 5;
const MAX_B64 = 7_000_000; // about 5 MB of image data, the API's limit for one image

/** Pasted or dropped images: base64 data of the four types the model reads. */
function images(v: unknown): ImageInput[] | string {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_IMAGES) return `at most ${MAX_IMAGES} images`;
  const out: ImageInput[] = [];
  for (const i of v as Record<string, unknown>[]) {
    if (!i || typeof i.mediaType !== 'string' || !TYPES.has(i.mediaType)) return 'images must be PNG, JPEG, GIF or WebP';
    if (typeof i.data !== 'string' || !i.data || i.data.length > MAX_B64 || !/^[A-Za-z0-9+/]+=*$/.test(i.data)) return 'each image must be base64 and under 5 MB';
    out.push({ mediaType: i.mediaType as ImageInput['mediaType'], data: i.data });
  }
  return out;
}

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** POST { project, text, images? }: send a message; starts or joins the thread's run. */
export async function POST(req: Request, ctx: Ctx) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req, MAX_IMAGES * MAX_B64 + 200_000);
  const text = str(body?.text, 100_000);
  const id = (await ctx.params).id;
  const project = (await findThread(id))?.project ?? (await getProject(str(body?.project, 50) ?? ''));
  if (!project || !text) return fail(400, 'project and text are required');
  const imgs = images(body?.images);
  if (typeof imgs === 'string') return fail(400, imgs);
  try {
    await send(project, id, text, { images: imgs });
  } catch (e) {
    return fail(500, (e as Error).message);
  }
  return Response.json({ ok: true });
}
