import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkLocation, listFolders, localPath, locationProblem, makeProjectDir } from '@/lib/server/folders';

const win = process.platform === 'win32';
let tmp = '';
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-folders-'));
  for (const d of ['beta', 'Alpha', '.hidden', 'node_modules']) fs.mkdirSync(path.join(tmp, d));
  fs.writeFileSync(path.join(tmp, 'file.txt'), 'x');
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('localPath', () => {
  it('refuses network, device and relative paths', () => {
    for (const p of ['\\\\server\\share', '//server/share', '\\\\?\\C:\\x', '\\\\.\\C:', '/\\server\\x']) expect(() => localPath(p)).toThrow(/Network/);
    for (const p of ['', 'work', '..\\work', 'C:work']) expect(() => localPath(p)).toThrow(/full path/);
    if (win) expect(() => localPath('\\Windows')).toThrow(/full path/);
  });
});

describe('checkLocation', () => {
  it('accepts any ordinary folder', async () => {
    expect(await checkLocation(tmp)).toBe(path.resolve(tmp));
  });

  it('refuses a missing folder and a file', async () => {
    await expect(checkLocation(path.join(tmp, 'nope'))).rejects.toThrow(/does not exist/);
    await expect(checkLocation(path.join(tmp, 'file.txt'))).rejects.toThrow(/does not exist/);
  });

  it('refuses reserved and generated folders', async () => {
    const home = os.homedir();
    for (const d of [path.join(home, '.claude', 'skills'), path.join(home, '.ssh'), process.cwd(), path.join(tmp, 'node_modules'), path.join(tmp, '.GIT', 'x')]) expect(locationProblem(d)).not.toBeNull();
    if (win) expect(locationProblem('C:\\WINDOWS\\System32')).not.toBeNull();
    expect(locationProblem(path.join(home, '.claude-work'))).toBeNull();
    await expect(checkLocation(path.join(tmp, 'node_modules'))).rejects.toThrow(/node_modules/);
  });

  it('refuses a link that leads into a reserved folder', async () => {
    const link = path.join(tmp, 'link');
    fs.symlinkSync(process.cwd(), link, 'junction');
    await expect(checkLocation(link)).rejects.toThrow(/reserved/);
    fs.unlinkSync(link);
  });
});

describe('makeProjectDir', () => {
  it('creates a folder, reuses an empty one, and refuses one with files', async () => {
    const dir = path.join(tmp, 'app');
    await makeProjectDir(dir);
    fs.mkdirSync(path.join(dir, '.git'));
    await expect(makeProjectDir(dir)).resolves.toBeUndefined();
    fs.writeFileSync(path.join(dir, 'notes.md'), 'mine');
    await expect(makeProjectDir(dir)).rejects.toThrow(/not empty/);
    expect(fs.readFileSync(path.join(dir, 'notes.md'), 'utf8')).toBe('mine');
    await expect(makeProjectDir(path.join(tmp, 'file.txt'))).rejects.toThrow(/already exists/);
    fs.rmSync(dir, { recursive: true });
  });
});

describe('listFolders', () => {
  it('lists folders only, sorted, without hidden or generated ones', async () => {
    const r = await listFolders(tmp);
    expect(r.folders).toEqual(['Alpha', 'beta']);
    expect(r.parent).toBe(path.dirname(path.resolve(tmp)));
  });

  it('goes up from a drive to the list of drives', async () => {
    const top = path.parse(path.resolve(tmp)).root;
    expect((await listFolders(top)).parent).toBe('');
    const all = await listFolders('');
    expect(all.parent).toBeNull();
    expect(all.folders).toContain(top);
  });
});
