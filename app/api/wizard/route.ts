import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { DOC_KEYS, STACK_PRESETS } from '@/lib/docs';
import { draftPrompt } from '@/lib/server/docs';
import { checkLocation, makeProjectDir } from '@/lib/server/folders';
import { gitInit } from '@/lib/server/git';
import { addProject, getSettings, newThreadMeta, updateProject } from '@/lib/server/registry';
import { checkRequest, fail, readBody, str } from '@/lib/server/request';
import { send } from '@/lib/server/runner';
import type { DocKey, Effort } from '@/lib/types';

const MODELS = ['opus', 'sonnet', 'haiku'];
const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export const dynamic = 'force-dynamic';

/** Folder names: letters, digits, dot, dash, underscore; no leading dot. */
const FOLDER = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

/**
 * POST { name, folder, location?, docs, mode: 'quick' | 'detailed', brief, notes?, stack? }
 * Creates the folder in `location` (default: the projects root), runs git init, registers the project and starts
 * the drafting thread (Auto-accept edits: it only writes the docs, inside the new folder).
 */
export async function POST(req: Request) {
  const bad = checkRequest(req);
  if (bad) return bad;
  const body = await readBody(req);
  const name = str(body?.name, 80);
  const folder = str(body?.folder, 64);
  const mode = body?.mode === 'detailed' ? 'detailed' : 'quick';
  const brief = str(body?.brief, 20_000) ?? '';
  if (!name || !folder || !FOLDER.test(folder)) return fail(400, 'a name and a folder name (letters, digits, - _ .) are required');

  const asked = Array.isArray(body?.docs) ? (body.docs as DocKey[]).filter((k) => DOC_KEYS.includes(k)) : [];
  const docs = [...new Set<DocKey>(['claude', 'requirements', ...asked])];
  const notes: Partial<Record<DocKey, string>> = {};
  if (body?.notes && typeof body.notes === 'object') {
    for (const k of docs) {
      const v = str((body.notes as Record<string, unknown>)[k], 20_000);
      if (v) notes[k] = v;
    }
  }
  if (mode === 'quick' && !brief) return fail(400, 'write a short brief');
  if (mode === 'detailed' && !brief && !Object.keys(notes).length) return fail(400, 'write a brief or notes for at least one doc');
  const stack = STACK_PRESETS.includes(body?.stack as (typeof STACK_PRESETS)[number]) ? (body?.stack as string) : undefined;

  let dir: string;
  try {
    dir = path.join(await checkLocation(str(body?.location, 1000) ?? (await getSettings()).projectsRoot), folder);
  } catch (e) {
    return fail(400, (e as Error).message);
  }
  try {
    await makeProjectDir(dir);
  } catch (e) {
    return fail(409, (e as Error).message);
  }
  await gitInit(dir).catch(() => {});

  const project = await addProject({ dir, name, docs });
  const threadId = randomUUID();
  const fresh = await updateProject(project.id, (p) => {
    p.threads[threadId] = { ...newThreadMeta(), title: 'Draft the project docs' };
    p.docsReview = { threadId, startedAt: new Date().toISOString() };
    if (MODELS.includes(body?.model as string)) p.model = body?.model as string;
    if (EFFORTS.includes(body?.effort as Effort)) p.effort = body?.effort as Effort;
  });
  try {
    await send(fresh, threadId, await draftPrompt({ name, docs, mode, brief, notes, stack }), { mode: 'acceptEdits', echo: true });
  } catch (e) {
    // Don't leave the project waiting for a review of drafts that never started.
    await updateProject(fresh.id, (p) => {
      delete p.docsReview;
    }).catch(() => {});
    return fail(500, `Could not start drafting: ${(e as Error).message}`);
  }
  return Response.json({ ok: true, project: fresh, threadId });
}
