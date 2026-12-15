import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { draftOrder } from '@/lib/docs';
import { draftPrompt, getTemplate } from '@/lib/server/docs';

// A temp projects root and data folder, so the tests never read this machine's settings or boilerplate.
const h = vi.hoisted(() => ({ settings: { projectsRoot: '', boilerplateDir: undefined as string | undefined } }));
vi.mock('@/lib/server/registry', () => ({ getSettings: async () => h.settings }));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-docs-'));
vi.stubEnv('STUDIO_DATA_DIR', path.join(tmp, 'data'));
beforeEach(() => void (h.settings = { projectsRoot: path.join(tmp, 'empty'), boilerplateDir: undefined }));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(tmp, file)), { recursive: true });
  fs.writeFileSync(path.join(tmp, file), text);
};

describe('draftOrder', () => {
  it('keeps doc order and puts CLAUDE.md last', () => {
    expect(draftOrder(['claude', 'todo', 'requirements'])).toEqual(['requirements', 'todo', 'claude']);
    expect(draftOrder(['claude', 'implementation', 'requirements'])).toEqual(['requirements', 'implementation', 'claude']);
  });
});

describe('getTemplate', () => {
  it('prefers your version, then the boilerplate folder, then the default, per file', async () => {
    expect((await getTemplate('todo')).source).toBe('default');

    put('root/00-CLAUDE-BOILERPLATE/TODO.md', 'from root');
    h.settings.projectsRoot = path.join(tmp, 'root');
    expect(await getTemplate('todo')).toEqual({ content: 'from root', source: 'boilerplate' });
    expect((await getTemplate('database')).source).toBe('default'); // not in the boilerplate

    put('mine/TODO.md', 'from setting');
    h.settings.boilerplateDir = path.join(tmp, 'mine');
    expect((await getTemplate('todo')).content).toBe('from setting');

    put('data/templates/todo.md', 'custom');
    expect(await getTemplate('todo')).toEqual({ content: 'custom', source: 'custom' });
    fs.rmSync(path.join(tmp, 'data'), { recursive: true });
  });
});

describe('draftPrompt', () => {
  it('fills the project name in a boilerplate and includes TODO.md', async () => {
    put('root/00-CLAUDE-BOILERPLATE/TODO.md', '# TODO: {{project name}}\n- [ ] {{task}}');
    h.settings.projectsRoot = path.join(tmp, 'root');
    const p = await draftPrompt({ name: 'Cash $& Co', docs: ['claude', 'requirements', 'todo'], mode: 'quick', brief: 'x', notes: {} });
    expect(p).toContain('### TODO.md');
    expect(p).toContain('# TODO: Cash $& Co\n- [ ] {{task}}');
    expect(p).not.toContain('{{project name}}');
  });

  it('quick mode carries the brief, the templates in order, and the stack choice', async () => {
    const p = await draftPrompt({ name: 'Demo', docs: ['claude', 'requirements'], mode: 'quick', brief: 'A tiny app', notes: {}, stack: 'Next.js + Supabase' });
    expect(p).toContain('A tiny app');
    expect(p).toContain('Stack: Next.js + Supabase');
    expect(p.indexOf('### docs/requirements.md')).toBeLessThan(p.indexOf('### CLAUDE.md'));
    expect(p).toContain('# CLAUDE.md: Demo');
    expect(p).not.toContain('{{name}}');
    expect(p).not.toContain('docs/architecture.md\nHolds');
  });

  it('detailed mode includes only the notes given', async () => {
    const p = await draftPrompt({ name: 'Demo', docs: ['claude', 'requirements', 'database'], mode: 'detailed', brief: '', notes: { database: 'Use Postgres' }, stack: 'Let Weeblet decide' });
    expect(p).toContain('Notes for docs/database.md:\nUse Postgres');
    expect(p).not.toContain('Notes for docs/requirements.md');
    expect(p).toContain('choose it yourself');
  });
});
