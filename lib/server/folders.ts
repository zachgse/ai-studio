import 'server-only';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { within } from './guard';

// Where new projects may go: any local folder except system folders, Claude's and SSH's own
// folders, generated folders and this app. Also lists folders for the wizard's browser.

export type FolderList = { path: string; parent: string | null; folders: string[] };

const GENERATED = new Set(['node_modules', '.next', '.git']);

const reserved = () =>
  [
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramData,
    path.join(os.homedir(), '.claude'),
    path.join(os.homedir(), '.ssh'),
    process.cwd(),
  ].filter((d): d is string => !!d);

/** An absolute local path, normalised. Network and device paths are refused before any disk access: opening one can send the Windows login to another machine. */
export function localPath(input: string): string {
  const p = input.trim();
  if (/^[\\/]{2}/.test(p)) throw new Error('Network folders are not supported');
  const absolute = process.platform === 'win32' ? /^[a-z]:[\\/]/i.test(p) : path.isAbsolute(p);
  if (!absolute) throw new Error('Use a full path, such as D:\\Work');
  return path.resolve(p);
}

/** Why a new project can't be created in `dir`, or null. Pure: no disk access. */
export function locationProblem(dir: string): string | null {
  if (dir.split(/[\\/]/).some((s) => GENERATED.has(s.toLowerCase()))) return 'Projects cannot go inside node_modules, .next or .git';
  if (reserved().some((r) => within(dir, r))) return 'That folder is reserved for the system or an app. Choose another location';
  return null;
}

/** The folder a new project will be created in. Throws a message for the user when it can't be used. */
export async function checkLocation(input: string): Promise<string> {
  const dir = localPath(input);
  const real = await fs.realpath(dir).catch(() => null);
  if (!real || !(await fs.stat(real)).isDirectory()) throw new Error(`${dir} does not exist`);
  // Check the real path too, so a link can't lead into a reserved folder.
  const problem = locationProblem(dir) ?? locationProblem(localPath(real));
  if (problem) throw new Error(problem);
  return dir;
}

/** Create the project folder, or reuse it when it is empty (a fresh .git is fine). Never draft over someone's files. */
export async function makeProjectDir(dir: string): Promise<void> {
  try {
    await fs.mkdir(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw new Error(`Could not create ${dir}`);
    const entries = await fs.readdir(dir).catch(() => null);
    if (!entries || entries.some((n) => n !== '.git')) throw new Error(`${dir} already exists and is not empty`);
  }
}

async function drives(): Promise<string[]> {
  if (process.platform !== 'win32') return ['/'];
  const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`);
  const found = await Promise.all(all.map((d) => fs.access(d).then(() => true, () => false)));
  return all.filter((_, i) => found[i]);
}

/** Folders inside `input`; an empty path lists the drives. Hidden and generated folders are left out. */
export async function listFolders(input: string): Promise<FolderList> {
  if (!input.trim()) return { path: '', parent: null, folders: await drives() };
  const dir = localPath(input);
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    throw new Error(`Could not open ${dir}`);
  });
  const folders = entries
    .filter((e) => e.isDirectory() && !/^[.$]/.test(e.name) && !GENERATED.has(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  const up = path.dirname(dir);
  return { path: dir, parent: up === dir ? '' : up, folders };
}
