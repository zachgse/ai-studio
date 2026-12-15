import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-registry-'));
const root = path.join(tmp, 'projects');
const other = path.join(tmp, 'elsewhere', 'mine');
let reg: typeof import('@/lib/server/registry');

beforeAll(async () => {
  vi.stubEnv('STUDIO_DATA_DIR', path.join(tmp, 'data')); // read when the module loads
  for (const d of ['beta', 'Alpha', '.hidden', 'node_modules']) fs.mkdirSync(path.join(root, d), { recursive: true });
  fs.writeFileSync(path.join(root, 'file.txt'), 'x');
  fs.mkdirSync(other, { recursive: true });
  reg = await import('@/lib/server/registry');
  await reg.saveSettings({ projectsRoot: root });
});
afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const names = async () => (await reg.syncProjects()).map((p) => p.name);

it('lists every project folder once, with a stable id', async () => {
  const [a, b] = await Promise.all([reg.syncProjects(), reg.syncProjects()]);
  expect(a.map((p) => p.name)).toEqual(['Alpha', 'beta']);
  expect(b.map((p) => p.id)).toEqual(a.map((p) => p.id));
  expect(await reg.getProject(a[0].id)).toMatchObject({ dir: path.join(root, 'Alpha'), found: true });
});

it('keeps projects from other folders, which can be removed', async () => {
  const p = await reg.addProject({ dir: other });
  expect(await names()).toEqual(['Alpha', 'beta', 'mine']);
  await reg.removeProject(p.id);
  expect(await names()).toEqual(['Alpha', 'beta']);
});

it('hides a project while its folder is gone and keeps its settings', async () => {
  const beta = (await reg.syncProjects())[1];
  await reg.updateProject(beta.id, (p) => void (p.mode = 'plan'));
  fs.rmdirSync(path.join(root, 'beta'));
  expect(await names()).toEqual(['Alpha']);
  fs.mkdirSync(path.join(root, 'beta'));
  expect((await reg.syncProjects())[1]).toMatchObject({ id: beta.id, mode: 'plan' });
});

it('follows a changed projects folder, and survives a missing one', async () => {
  await reg.saveSettings({ projectsRoot: path.dirname(other) });
  expect(await names()).toEqual(['mine']);
  await reg.saveSettings({ projectsRoot: path.join(tmp, 'nope') });
  expect(await names()).toEqual([]);
});
