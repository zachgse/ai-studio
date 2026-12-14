import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { nanoid } from 'nanoid';
import type { Project, Settings, ThreadMeta } from '@/lib/types';
import { within } from './guard';

// The app's own state: data/projects.json and data/settings.json (see docs/database.md).
// Writes are serialised through one promise chain and are atomic (tmp file + rename).
// STUDIO_DATA_DIR lets the end-to-end tests use their own registry.
const DATA = process.env.STUDIO_DATA_DIR ? path.resolve(process.env.STUDIO_DATA_DIR) : path.join(process.cwd(), 'data');
const PROJECTS_FILE = path.join(DATA, 'projects.json');
const SETTINGS_FILE = path.join(DATA, 'settings.json');

type ProjectsFile = { version: 1; projects: Project[] };

const g = globalThis as typeof globalThis & { __studioWrite?: Promise<unknown> };

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw e;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2));
  // On Windows, rename fails with EPERM/EBUSY while another request is reading the target. Retry briefly.
  for (let i = 0; ; i++) {
    try {
      return await fs.rename(tmp, file);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 20 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw e;
      await new Promise((r) => setTimeout(r, 15 + i * 10));
    }
  }
}

/** Run `fn` after every earlier write has finished. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = (g.__studioWrite ?? Promise.resolve()).then(fn, fn);
  g.__studioWrite = next.catch(() => {});
  return next;
}

// ---------- settings ----------

export function defaultSettings(): Settings {
  return { version: 1, projectsRoot: path.join(os.homedir(), 'Documents', 'Projects'), notifications: true };
}

export async function getSettings(): Promise<Settings> {
  return { ...defaultSettings(), ...(await readJson<Partial<Settings>>(SETTINGS_FILE, {})) };
}

export function saveSettings(patch: Partial<Omit<Settings, 'version'>>): Promise<Settings> {
  return serial(async () => {
    const next = { ...(await getSettings()), ...patch, version: 1 as const };
    await writeJson(SETTINGS_FILE, next);
    return next;
  });
}

// ---------- projects ----------

async function load(): Promise<ProjectsFile> {
  const file = await readJson<ProjectsFile>(PROJECTS_FILE, { version: 1, projects: [] });
  if (file.version !== 1) throw new Error(`data/projects.json has unknown version ${String(file.version)}`);
  return file;
}

export async function listProjects(): Promise<Project[]> {
  return (await load()).projects;
}

export async function getProject(id: string): Promise<Project | undefined> {
  return (await load()).projects.find((p) => p.id === id);
}

/** Change one project inside the write lock. `fn` mutates the project in place. */
export function updateProject(id: string, fn: (p: Project) => void): Promise<Project> {
  return serial(async () => {
    const file = await load();
    const p = file.projects.find((x) => x.id === id);
    if (!p) throw new Error('project not found');
    fn(p);
    await writeJson(PROJECTS_FILE, file);
    return p;
  });
}

export function addProject(input: { dir: string; name?: string; docs?: Project['docs'] }): Promise<Project> {
  return serial(async () => {
    const dir = path.resolve(input.dir);
    const stat = await fs.stat(dir).catch(() => null);
    if (!stat?.isDirectory()) throw new Error('folder does not exist');
    const file = await load();
    const same = file.projects.find((p) => within(p.dir, dir) && within(dir, p.dir));
    if (same) return same;
    const project: Project = {
      id: nanoid(10),
      name: input.name?.trim() || path.basename(dir),
      dir,
      createdAt: new Date().toISOString(),
      docs: input.docs ?? ['claude', 'requirements'],
      mode: 'default',
      pinnedSkills: [],
      pinnedDocs: [],
      threads: {},
    };
    file.projects.push(project);
    await writeJson(PROJECTS_FILE, file);
    return project;
  });
}

/** Removes the registry entry only; the folder is never touched. */
export function removeProject(id: string): Promise<void> {
  return serial(async () => {
    const file = await load();
    file.projects = file.projects.filter((p) => p.id !== id);
    await writeJson(PROJECTS_FILE, file);
  });
}

export function newThreadMeta(): ThreadMeta {
  return { createdAt: new Date().toISOString(), started: false, costUsd: 0, lastState: 'idle', sessionAllow: [] };
}

/** Find which project a thread belongs to. */
export async function findThread(threadId: string): Promise<{ project: Project; meta: ThreadMeta } | undefined> {
  for (const project of await listProjects()) {
    const meta = project.threads[threadId];
    if (meta) return { project, meta };
  }
  return undefined;
}
