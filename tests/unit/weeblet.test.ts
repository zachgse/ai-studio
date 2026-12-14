import { describe, expect, it } from 'vitest';
import type { ChatItem, ThreadView } from '@/lib/client/store';
import { poseOf } from '@/lib/weeblet';

const view = (state: ThreadView['state'], items: ChatItem[] = []): ThreadView => ({ items, loaded: true, state, costUsd: 0 });
const tool = (name: string, input: unknown, ok?: boolean): ChatItem => ({ kind: 'tool', id: name + Math.random(), name, input, ok });

describe('poseOf', () => {
  it('is idle with no run, done or error right after one', () => {
    expect(poseOf(undefined, false).pose).toBe('idle');
    expect(poseOf(view('idle'), false, { ok: true })).toEqual({ pose: 'done', bubble: 'Done!' });
    expect(poseOf(view('idle'), false, { ok: false }).pose).toBe('error');
    expect(poseOf(view('error'), false).pose).toBe('error');
  });

  it('waits whenever an ask is open', () => {
    expect(poseOf(view('running'), true).pose).toBe('waiting');
    expect(poseOf(view('waiting'), false).pose).toBe('waiting');
  });

  it('follows the running tool', () => {
    expect(poseOf(view('running', [tool('Read', { file_path: 'C:\\p\\src\\app.ts' })]), false)).toEqual({ pose: 'reading', bubble: 'app.ts' });
    expect(poseOf(view('running', [tool('Edit', { file_path: '/p/docs/a.md' })]), false)).toEqual({ pose: 'editing', bubble: 'a.md' });
    expect(poseOf(view('running', [tool('Bash', { command: 'npm test' })]), false)).toEqual({ pose: 'running', bubble: 'npm test' });
    expect(poseOf(view('running', [tool('Grep', { pattern: 'TODO' })]), false).bubble).toBe('TODO');
  });

  it('thinks when no tool is running', () => {
    expect(poseOf(view('running', [tool('Bash', { command: 'ls' }, true)]), false).pose).toBe('thinking');
    expect(poseOf(view('running', [{ kind: 'text', id: 'a', role: 'assistant', text: 'hi' }]), false).pose).toBe('thinking');
  });

  it('shortens long commands', () => {
    const b = poseOf(view('running', [tool('Bash', { command: 'x'.repeat(80) })]), false).bubble;
    expect(b.length).toBe(34);
    expect(b.endsWith('…')).toBe(true);
  });
});
