import 'server-only';
// What the composer can autocomplete: skills (`/name`) and project files (`@path`).
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { git } from './git';

export type SkillInfo = { name: string; description: string; scope: 'user' | 'project' };

/** Read `name` and `description` from a SKILL.md front matter. Exported for tests. */
export function parseFrontMatter(text: string): { name?: string; description?: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return {};
  const out: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(name|description):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

async function skillsIn(dir: string, scope: SkillInfo['scope']): Promise<SkillInfo[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(
    entries
      .filter((e) => e.isDirectory() || e.isSymbolicLink())
      .map(async (e) => {
        const text = await fs.readFile(path.join(dir, e.name, 'SKILL.md'), 'utf8').catch(() => null);
        if (text === null) return null;
        const fm = parseFrontMatter(text);
        return { name: fm.name || e.name, description: (fm.description ?? '').slice(0, 300), scope };
      }),
  );
  return found.filter((s): s is SkillInfo => !!s);
}

/** The user's global skills plus the project's own `.claude/skills`. Project skills win on a name clash. */
export async function listSkills(projectDir: string): Promise<SkillInfo[]> {
  const [user, project] = await Promise.all([skillsIn(path.join(os.homedir(), '.claude', 'skills'), 'user'), skillsIn(path.join(projectDir, '.claude', 'skills'), 'project')]);
  const byName = new Map<string, SkillInfo>();
  for (const s of [...user, ...project]) byName.set(s.name, s);
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const SKIP = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'out', 'coverage', '.turbo', '.vercel', 'test-results']);
const MAX_FILES = 5000;

async function walk(root: string): Promise<string[]> {
  const out: string[] = [];
  const queue = [''];
  while (queue.length && out.length < MAX_FILES) {
    const rel = queue.shift()!;
    const entries = await fs.readdir(path.join(root, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) queue.push(p);
      } else out.push(p);
    }
  }
  return out;
}

/** Project files (git's view when it is a repo: tracked + untracked, ignoring .gitignore'd). */
export async function listFiles(projectDir: string): Promise<string[]> {
  try {
    const out = await git(projectDir, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
    return [...new Set(out.split('\0').filter(Boolean))].slice(0, MAX_FILES);
  } catch {
    return walk(projectDir);
  }
}

/** Best matches for a query: file-name hits first, then path hits, shorter paths first. */
export function rankFiles(files: string[], q: string, limit = 30): string[] {
  const needle = q.toLowerCase().replace(/\\/g, '/');
  if (!needle) return files.slice().sort((a, b) => a.length - b.length || a.localeCompare(b)).slice(0, limit);
  const scored: [number, string][] = [];
  for (const f of files) {
    const lower = f.toLowerCase();
    const i = lower.indexOf(needle);
    if (i === -1) continue;
    const base = lower.lastIndexOf('/') + 1;
    scored.push([(i >= base ? 0 : 1000) + (i === base ? -500 : 0) + f.length, f]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, limit).map((x) => x[1]);
}
