import 'server-only';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { addedFile, isDoc, parseDiff, parseStatus, type ChangedFile, type DiffLine } from '@/lib/diff';
import { within } from './guard';

const run = promisify(execFile);
const MAX_DIFF = 400_000;

/** Run git in `cwd` without a shell. Throws with git's own message on failure. */
export async function git(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await run('git', ['-c', 'core.quotepath=off', ...args], { cwd, windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
    return stdout;
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    throw new Error((err.stderr || err.stdout || err.message).trim());
  }
}

export async function gitInit(cwd: string): Promise<void> {
  await git(cwd, ['init', '-q']);
}

export type GitState =
  | { repo: false }
  | { repo: true; branch: string; hasHead: boolean; files: (ChangedFile & { doc: boolean })[] };

export async function gitState(dir: string): Promise<GitState> {
  try {
    if ((await git(dir, ['rev-parse', '--is-inside-work-tree'])).trim() !== 'true') return { repo: false };
  } catch {
    return { repo: false };
  }
  const [branch, hasHead, status] = await Promise.all([
    git(dir, ['branch', '--show-current']).then((s) => s.trim() || '(detached)').catch(() => '?'),
    git(dir, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false),
    git(dir, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
  ]);
  return { repo: true, branch, hasHead, files: parseStatus(status).map((f) => ({ ...f, doc: isDoc(f.path) })) };
}

/** The diff of one changed file. Only paths git reports as changed are allowed. */
export async function fileDiff(dir: string, file: string): Promise<DiffLine[]> {
  const state = await gitState(dir);
  if (!state.repo) throw new Error('not a git repository');
  const entry = state.files.find((f) => f.path === file);
  if (!entry) throw new Error('that file has no changes');
  const abs = path.resolve(dir, entry.path);
  if (!within(abs, dir)) throw new Error('path outside the project');

  if (entry.status === 'untracked' || (entry.status === 'added' && !state.hasHead)) {
    const buf = await fs.readFile(abs);
    if (buf.includes(0)) return [{ kind: 'note', text: 'Binary file added.' }];
    if (buf.length > MAX_DIFF) return [{ kind: 'note', text: `New file, ${Math.round(buf.length / 1024)} KB: too large to show.` }];
    return addedFile(buf.toString('utf8'));
  }
  const args = state.hasHead ? ['diff', 'HEAD', '-M', '--', entry.path, ...(entry.from ? [entry.from] : [])] : ['diff', '--cached', '--', entry.path];
  const out = await git(dir, args);
  if (out.length > MAX_DIFF) return [{ kind: 'note', text: 'Diff too large to show.' }];
  const lines = parseDiff(out);
  return lines.length ? lines : [{ kind: 'note', text: 'No content changes (mode or whitespace only).' }];
}

/** Stage everything (or the given changed files) and commit. Returns the new commit's short hash. */
export async function commit(dir: string, message: string, files?: string[]): Promise<string> {
  const state = await gitState(dir);
  if (!state.repo) throw new Error('not a git repository');
  const changed = new Set(state.files.flatMap((f) => (f.from ? [f.path, f.from] : [f.path])));
  const pick = files?.filter((f) => changed.has(f));
  if (files && !pick?.length) throw new Error('none of those files have changes');
  if (pick) await git(dir, ['add', '-A', '--', ...pick]);
  else await git(dir, ['add', '-A']);
  await git(dir, ['commit', '-q', '-m', message]);
  return (await git(dir, ['rev-parse', '--short', 'HEAD'])).trim();
}
